import { randomUUID } from 'node:crypto'

import { z } from 'zod'

import type {
  Company,
  Device,
  DeviceCredentials,
  Justification,
  JustificationCodeMapping,
  JustificationType,
  PunchReason,
  PunchReasonMapping,
  Synchronization,
  TCompanyWithDeviceCredentials,
  TInputData,
  User
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { KnownError, NotFoundError, ValidationError } from '@/infra/errors'
import { realtimeService } from '@/infra/realtime'
import { accountModel } from '@/models/account/model'
import type { TAuditActor } from '@/models/audit-event/utils'
import { companyModel } from '@/models/company/model'
import { updateSchema as companyUpdateSchema } from '@/models/company/schema'
import type {
  TCompanyChange,
  TDeviceCompanyField
} from '@/models/company/types'
import {
  DEVICE_COMPANY_FIELDS,
  diffDeviceCompany
} from '@/models/company/utils'
import { DeviceNotConfiguredError } from '@/models/device/errors'
import { deviceModel } from '@/models/device/model'
import type { TDeviceCompany, TDeviceUser } from '@/models/device/types'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { holidayModel } from '@/models/holiday/model'
import { findHolidayOnDate } from '@/models/holiday/utils'
import { buildJustificationEvent } from '@/models/justification/model'
import { createSchema as justificationCreateSchema } from '@/models/justification/schema'
import { findOverlappingJustification } from '@/models/justification/utils'
import { justificationTypeModel } from '@/models/justification-type/model'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import { punchReasonModel } from '@/models/punch-reason/model'
import type { TPunchTreatment } from '@/models/punch-reason/utils'
import { punchRecordModel } from '@/models/punch-record/model'
import {
  createIncludedSchema,
  createManyExistentsInAfdSchema
} from '@/models/punch-record/schema'
import type { TPunchRecordEventData } from '@/models/punch-record/types'
import { recordRetentionModel } from '@/models/record-retention/model'
import {
  buildAssignmentEvent,
  shiftAssignmentModel
} from '@/models/shift-assignment/model'
import {
  buildShiftPatternEvent,
  shiftPatternModel
} from '@/models/shift-pattern/model'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import { timeCardReportModel } from '@/models/time-card-report/model'
import type { TTimeCardReportFormat } from '@/models/time-card-report/types'
import { buildUserEvent, userModel } from '@/models/user/model'
import { deviceRepository } from '@/repositories/device-repository'
import { justificationCodeMappingRepository } from '@/repositories/justification-code-mapping-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { punchReasonMappingRepository } from '@/repositories/punch-reason-mapping-repository'
import { synchronizationRepository } from '@/repositories/synchronization-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'

import {
  filterAfterDate,
  filterBeforeDate,
  filterDiscardedRecords,
  getFormerUsersToCreate,
  mapParsedAfdToPunchRecordCreateMany,
  parseAfd,
  parseAfdEmployeeRecords
} from './_utils/afd'
import { isAfdRecordLine } from './_utils/afd-file'
import {
  checkPeriodSequence,
  checkSequence,
  findFileMarker,
  findPeriodMarker,
  hashRecord,
  parseSequence
} from './_utils/nsr'
import {
  collectMotives,
  getDisregardedMotive,
  getImportedPunchReason,
  getIncludedMotive,
  getMotiveKey,
  getUsersToUpdate,
  matchUsers,
  planPunchRecords,
  resolveMotives
} from './_utils/report'
import { runSynchronization } from './_utils/runner'
import { getShiftPatternsToImport } from './_utils/shift-pattern'
import { mapDeviceUserToUser, mapDeviceUserToUserFields } from './_utils/user'
import {
  AfdFileSerialNumberMissingError,
  AfdFileSerialNumberUnknownError,
  DeviceCompanyMissingError,
  DeviceSwapNotPendingError,
  DeviceSwapPendingError,
  EmptyAfdFileError,
  InvalidAfdRecordError,
  RealtimeNotConfiguredError,
  SynchronizationAgentOfflineError,
  SynchronizationDeviceMissingError,
  SynchronizationNotRunningError,
  SynchronizationPeriodBeforeStartError,
  SynchronizationPeriodFutureError,
  SynchronizationRequestError,
  SynchronizationRunningError,
  SynchronizationStartDateMissingError
} from './errors'
import {
  companyReferenceSchema,
  companySynchronizationSchema,
  failSchema,
  importFileSchema,
  receiveDeviceSchema,
  receiveRecordsSchema,
  requestStatusSchema,
  saveStartDateSchema,
  startAfdFileSchema,
  startSchema,
  synchronizationReferenceSchema,
  synchronizationRequestSchema
} from './schema'
import type {
  TAfdFileImportResult,
  TAfdSequenceRecord,
  TAgentCheck,
  TAgentConnectionTest,
  TCompanyDevices,
  TCompanySynchronizationParams,
  TFileImportResult,
  TFileSynchronizationParams,
  TMotiveResolutions,
  TRealtimeToken,
  TReportMotive,
  TSynchronizationDevice,
  TSynchronizationFailure,
  TSynchronizationOrigin,
  TSynchronizationPeriod,
  TSynchronizationRequest,
  TSynchronizationRequestMessage,
  TSynchronizationStart,
  TSynchronizationSummary
} from './types'
import {
  AGENT_CLIENT_ID,
  DEVICE_SYNCHRONIZATION_ORIGINS,
  getSynchronizationChannel,
  REALTIME_TOKEN_TTL_MINUTES,
  STALE_SYNCHRONIZATION_MINUTES,
  SYNCHRONIZATION_HISTORY_LIMIT,
  SYNCHRONIZATION_REQUEST_EVENT
} from './utils'

const findCompany = async (
  companyId: string
): Promise<
  TCompanyWithDeviceCredentials & { deviceCredentials: DeviceCredentials }
> => {
  const company = await companyModel.findUniqueById(companyId)
  if (!company.deviceCredentials) throw new DeviceNotConfiguredError()
  return { ...company, deviceCredentials: company.deviceCredentials }
}

// The server doesn't reach the device, so the company data is the one of the last synchronization (#196)
const loadSavedAndDeviceCompany = async (
  companyId: string
): Promise<[TCompanyWithDeviceCredentials, TDeviceCompany]> => {
  const company = await findCompany(companyId)
  const { deviceCompany } = company.deviceCredentials
  if (!deviceCompany) throw new DeviceCompanyMissingError()
  return [company, deviceCompany]
}

const loadCompanyChanges = async ({
  companyId
}: TCompanySynchronizationParams): Promise<TCompanyChange[]> => {
  const [company, deviceCompany] = await loadSavedAndDeviceCompany(companyId)
  return diffDeviceCompany(company, deviceCompany)
}

// The device has no registration, so the saved one is kept like every field the user chose to keep
const synchronizeCompany = async ({
  fields = DEVICE_COMPANY_FIELDS,
  companyId
}: TCompanySynchronizationParams & {
  fields?: readonly TDeviceCompanyField[]
}): Promise<Company> => {
  const input = companySynchronizationSchema.parse({ fields })
  const [company, deviceCompany] = await loadSavedAndDeviceCompany(companyId)
  const chosen = Object.fromEntries(
    input.fields.map((field) => [field, deviceCompany[field]])
  )
  try {
    return await companyModel.save({
      id: company.id,
      name: company.name,
      address: company.address ?? '',
      cpf: company.cpf ?? '',
      tipoDoc: company.tipoDoc ?? '',
      cpfCnpj: company.cpfCnpj ?? '',
      cei: company.cei ?? '',
      registration: company.registration,
      ...chosen
    })
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error
    throw new ValidationError({
      cause: error,
      message: 'Os dados escolhidos não formam um cadastro válido.',
      action:
        'Use os dados do relógio nos campos vazios ou inválidos, ou corrija-os no formulário da empresa.'
    })
  }
}

const saveDeviceUsers = async (
  deviceUsers: TDeviceUser[],
  companyId: string
): Promise<void> => {
  const foundUsers = await userModel.findManyByCompanyId(companyId)

  const deviceUsersToCreate: TDeviceUser[] = []
  const usersToUpdate: (Partial<TInputData<User>> & { id: string })[] = []

  for (const deviceUser of deviceUsers) {
    const fields = mapDeviceUserToUserFields(deviceUser, companyId)
    const foundUser = foundUsers.find((user) => user.pis === fields.pis)
    if (!foundUser) {
      deviceUsersToCreate.push(deviceUser)
      continue
    }
    usersToUpdate.push({
      ...fields,
      id: foundUser.id,
      cpf: fields.cpf ?? foundUser.cpf,
      onDevice: true
    })
  }

  const devicePisList = new Set(deviceUsers.map(({ pis }) => pis))
  for (const { id, pis, onDevice } of foundUsers) {
    if (onDevice && !devicePisList.has(pis)) {
      usersToUpdate.push({ id, onDevice: false })
    }
  }

  const usersToCreate = mapDeviceUserToUser(deviceUsersToCreate, companyId)

  await Promise.all([
    usersToCreate.length > 0 && userModel.createMany(usersToCreate),
    usersToUpdate.length > 0 && userModel.updateMany(usersToUpdate)
  ])

  await accountModel.createEmployeeAccounts(companyId)
}

const saveStartDate = async (
  input: {
    companyId: string
    syncStartDate: string
  },
  actor: TAuditActor
): Promise<void> => {
  const { companyId, syncStartDate } = saveStartDateSchema.parse(input)
  const { deviceCredentials } = await findCompany(companyId)
  await deviceCredentialsModel.saveSyncStartDate(
    { companyId, credentials: deviceCredentials },
    syncStartDate,
    actor
  )
}

const interruptStale = async (companyId: string): Promise<void> => {
  await synchronizationRepository.interruptStale({
    companyId,
    startedBefore: new Date(
      Date.now() - STALE_SYNCHRONIZATION_MINUTES * 60 * 1000
    ),
    errorMessage: 'A sincronização foi interrompida antes de terminar.',
    errorAction:
      'Nenhuma batida se perdeu: a próxima sincronização continua dela.'
  })
}

const findSyncStartDate = ({ syncStartDate }: DeviceCredentials): string => {
  if (!syncStartDate) throw new SynchronizationStartDateMissingError()
  return syncStartDate
}

// The punches before the start date are never saved, so a period before it would read nothing
const assertPeriod = (
  request: TSynchronizationRequest,
  syncStartDate: string
): void => {
  if (request.kind !== 'period') return
  if (request.start < syncStartDate) {
    throw new SynchronizationPeriodBeforeStartError(syncStartDate)
  }
  if (request.end > wallClockNow().format('YYYY-MM-DD')) {
    throw new SynchronizationPeriodFutureError()
  }
}

const getStartPoint = ({
  period,
  syncStartDate,
  lastNsr
}: {
  period: TSynchronizationPeriod | null
  syncStartDate: string
  lastNsr: number | null
}): TSynchronizationStart['from'] => {
  if (period) return { date: period.start }
  return lastNsr === null ? { date: syncStartDate } : { nsr: lastNsr }
}

const findCurrentDevice = async ({
  deviceId,
  companyId
}: {
  deviceId: string | null
  companyId: string
}): Promise<Device | null> =>
  deviceId
    ? await deviceRepository.findUnique({ id: deviceId, companyId })
    : null

// The agent only says which device it reached after the start, so the run reads from the marker of the
// current one, and `receiveDevice` refuses another device before a record is read (#208)
const start = async (input: {
  companyId: string
  origin: TSynchronizationOrigin
  requestId?: string
  request?: TSynchronizationRequest
}): Promise<TSynchronizationStart> => {
  const { companyId, requestId = null, request } = startSchema.parse(input)
  const { deviceCredentials } = await findCompany(companyId)
  const { model, ip, login, password } = deviceCredentials
  const device = await findCurrentDevice({
    deviceId: deviceCredentials.deviceId,
    companyId
  })
  const lastNsr = device?.lastNsr ?? null
  const syncStartDate = findSyncStartDate(deviceCredentials)
  assertPeriod(request, syncStartDate)
  await interruptStale(companyId)
  const period = request.kind === 'period' ? request : null
  const synchronization = await synchronizationRepository.start({
    companyId,
    origin: input.origin,
    requestId,
    periodStart: period?.start ?? null,
    periodEnd: period?.end ?? null,
    deviceId: null
  })
  if (!synchronization) throw new SynchronizationRunningError()
  return {
    id: synchronization.id,
    connection: { model, ip, login, password },
    from: getStartPoint({ period, syncStartDate, lastNsr })
  }
}

const findRunning = async ({
  id,
  companyId
}: {
  id: string
  companyId: string
}): Promise<Synchronization> => {
  const synchronization = await synchronizationRepository.findRunning({
    id,
    companyId
  })
  if (!synchronization) throw new SynchronizationNotRunningError(id)
  return synchronization
}

const failWith = async (
  { id, companyId }: { id: string; companyId: string },
  error: unknown
): Promise<never> => {
  if (error instanceof KnownError) {
    await synchronizationRepository.finish({
      id,
      companyId,
      status: 'failed',
      errorMessage: error.message,
      errorAction: error.action
    })
  }
  throw error
}

// The AEJ names the REP that recorded the punches, so the number of the first device is saved. Another
// number waits for the editor to confirm the swap, since the NSR restarts on a new device (#208)
const resolveDevice = async ({
  companyId,
  deviceCredentials,
  serialNumber
}: {
  companyId: string
  deviceCredentials: DeviceCredentials
  serialNumber: string
}): Promise<Device> => {
  const devices = await deviceRepository.findManyByCompanyId(companyId)
  const current = devices.find(({ id }) => id === deviceCredentials.deviceId)
  if (current?.serialNumber === serialNumber) return current
  const isKnown = devices.some((device) => device.serialNumber === serialNumber)
  const isFirst = current ? current.serialNumber === null : devices.length === 0
  if (!isKnown && isFirst) {
    return await deviceRepository.saveCurrent({
      deviceCredentialsId: deviceCredentials.id,
      device: {
        id: current?.id,
        companyId,
        model: deviceCredentials.model,
        serialNumber
      }
    })
  }
  await deviceRepository.savePendingSerialNumber({
    deviceCredentialsId: deviceCredentials.id,
    pendingSerialNumber: serialNumber
  })
  throw new DeviceSwapPendingError({
    current: current?.serialNumber ?? null,
    received: serialNumber
  })
}

const receiveDevice = async (input: {
  id: string
  companyId: string
  device: TSynchronizationDevice
}): Promise<void> => {
  const { id, companyId, device } = receiveDeviceSchema.parse(input)
  await findRunning({ id, companyId })
  try {
    const { deviceCredentials } = await findCompany(companyId)
    const { id: deviceId } = await resolveDevice({
      companyId,
      deviceCredentials,
      serialNumber: device.serialNumber
    })
    await synchronizationRepository.saveDeviceData({
      synchronizationId: id,
      deviceId,
      deviceCredentialsId: deviceCredentials.id,
      deviceCompany: device.company
    })
    await saveDeviceUsers(device.users, companyId)
  } catch (error) {
    await failWith({ id, companyId }, error)
  }
}

const getPeriod = ({
  periodStart,
  periodEnd
}: Synchronization): TSynchronizationPeriod | null =>
  periodStart && periodEnd ? { start: periodStart, end: periodEnd } : null

// The file goes through the browser, so the server checks every line of it again
const assertRecordLines = (afd: string): void => {
  const lines = afd.split('\n').filter((line) => line !== '')
  if (lines.some((line) => !isAfdRecordLine(line))) {
    throw new InvalidAfdRecordError()
  }
}

const getMarker = ({
  records,
  last,
  device,
  period,
  isFile
}: {
  records: TAfdSequenceRecord[]
  last: TAfdSequenceRecord
  device: Device
  period: TSynchronizationPeriod | null
  isFile: boolean
}): Pick<Device, 'lastNsr' | 'lastRecordHash'> | null => {
  if (isFile) return findFileMarker(records, device)
  if (period) return findPeriodMarker(records, device, period)
  return { lastNsr: last.nsr, lastRecordHash: hashRecord(last.line) }
}

const receiveRecords = async (input: {
  id: string
  companyId: string
  afd: string
}): Promise<void> => {
  const { id, companyId, afd } = receiveRecordsSchema.parse(input)
  const synchronization = await findRunning({ id, companyId })
  try {
    const { deviceCredentials } = await findCompany(companyId)
    const device =
      synchronization.deviceId &&
      (await deviceRepository.findUnique({
        id: synchronization.deviceId,
        companyId
      }))
    if (!device) throw new SynchronizationDeviceMissingError(id)
    const period = getPeriod(synchronization)
    const isFile = synchronization.origin === 'file'
    if (isFile) assertRecordLines(afd)
    const records = parseSequence(afd)
    if (period || isFile) {
      checkPeriodSequence(records, synchronization.lastNsr)
    } else checkSequence(records, device)
    const last = records.at(-1)
    if (!last) return
    const [users, discards] = await Promise.all([
      userModel.findManyByCompanyId(companyId),
      recordRetentionModel.findDiscards({ companyId, deviceId: device.id })
    ])
    const keptRecords = filterDiscardedRecords(parseAfd(afd), discards)
    const parsedAfd = filterAfterDate(
      filterBeforeDate(
        keptRecords,
        period?.start ?? deviceCredentials.syncStartDate
      ),
      period?.end ?? null
    )
    const formerUsers = getFormerUsersToCreate({
      records: parsedAfd,
      employeeRecords: parseAfdEmployeeRecords(afd),
      users,
      companyId
    })
    const punchRecords = mapParsedAfdToPunchRecordCreateMany(parsedAfd, {
      companyId,
      deviceId: device.id
    })
    await synchronizationRepository.saveRecords({
      synchronization: {
        id,
        firstNsr: synchronization.firstNsr ?? records[0].nsr,
        lastNsr: last.nsr
      },
      deviceId: device.id,
      marker: getMarker({
        records,
        last,
        device,
        period,
        isFile
      }),
      formerUsers,
      punchRecords:
        punchRecords.length > 0
          ? createManyExistentsInAfdSchema.parse(punchRecords)
          : []
    })
  } catch (error) {
    await failWith({ id, companyId }, error)
  }
}

const finish = async (
  input: z.input<typeof synchronizationReferenceSchema>
): Promise<void> => {
  const { id, companyId } = synchronizationReferenceSchema.parse(input)
  await findRunning({ id, companyId })
  await synchronizationRepository.finish({
    id,
    companyId,
    status: 'succeeded'
  })
}

const fail = async (input: {
  id: string
  companyId: string
  failure: TSynchronizationFailure
}): Promise<void> => {
  const { id, companyId, failure } = failSchema.parse(input)
  await findRunning({ id, companyId })
  await synchronizationRepository.finish({
    id,
    companyId,
    status: 'failed',
    errorMessage: failure.message,
    errorAction: failure.action
  })
}

const toDeviceSummary = ({
  id,
  model,
  serialNumber,
  lastNsr,
  replacedAt
}: Device): TCompanyDevices['devices'][number] => ({
  id,
  model,
  serialNumber,
  lastNsr,
  replacedAt
})

const findDevices = async (companyId: string): Promise<TCompanyDevices> => {
  const { deviceCredentials } = await findCompany(companyId)
  const devices = await deviceRepository.findManyByCompanyId(companyId)
  return {
    devices: devices.map((device) => toDeviceSummary(device)),
    currentDeviceId: deviceCredentials.deviceId,
    pendingSerialNumber: deviceCredentials.pendingSerialNumber
  }
}

// The AFD holds no number of the device it came from, so the editor types the serial number of one of the
// company's devices, like the name of a repository GitHub asks before removing it: the NSR marker only
// means something within one device, and only a device the agent reached has a serial number to type (#207, #208)
const startAfdFile = async (input: {
  companyId: string
  serialNumber: string
}): Promise<{ id: string }> => {
  const { companyId, serialNumber } = startAfdFileSchema.parse(input)
  const { deviceCredentials } = await findCompany(companyId)
  findSyncStartDate(deviceCredentials)
  const devices = await deviceRepository.findManyByCompanyId(companyId)
  if (devices.every((device) => device.serialNumber === null)) {
    throw new AfdFileSerialNumberMissingError()
  }
  const device = devices.find((device) => device.serialNumber === serialNumber)
  if (!device) throw new AfdFileSerialNumberUnknownError(serialNumber)
  await interruptStale(companyId)
  const synchronization = await synchronizationRepository.start({
    companyId,
    origin: 'file',
    requestId: null,
    periodStart: null,
    periodEnd: null,
    deviceId: device.id
  })
  if (!synchronization) throw new SynchronizationRunningError()
  return { id: synchronization.id }
}

const findPendingSwap = async (
  companyId: string
): Promise<DeviceCredentials & { pendingSerialNumber: string }> => {
  const { deviceCredentials } = await findCompany(companyId)
  const { pendingSerialNumber } = deviceCredentials
  if (!pendingSerialNumber) throw new DeviceSwapNotPendingError()
  return { ...deviceCredentials, pendingSerialNumber }
}

// A running synchronization reads from the marker of the current device, so the swap waits for it to end
const confirmDeviceSwap = async (input: {
  companyId: string
}): Promise<Device> => {
  const { companyId } = companyReferenceSchema.parse(input)
  const deviceCredentials = await findPendingSwap(companyId)
  await interruptStale(companyId)
  if (await synchronizationRepository.hasRunning(companyId)) {
    throw new SynchronizationRunningError()
  }
  return await deviceRepository.swap({
    deviceCredentialsId: deviceCredentials.id,
    device: {
      companyId,
      model: deviceCredentials.model,
      serialNumber: deviceCredentials.pendingSerialNumber
    }
  })
}

const rejectDeviceSwap = async (input: {
  companyId: string
}): Promise<void> => {
  const { companyId } = companyReferenceSchema.parse(input)
  const deviceCredentials = await findPendingSwap(companyId)
  await deviceRepository.savePendingSerialNumber({
    deviceCredentialsId: deviceCredentials.id,
    pendingSerialNumber: null
  })
}

const finishAfdFile = async (
  input: z.input<typeof synchronizationReferenceSchema>
): Promise<TAfdFileImportResult> => {
  const { id, companyId } = synchronizationReferenceSchema.parse(input)
  const synchronization = await findRunning({ id, companyId })
  if (synchronization.origin !== 'file') {
    throw new SynchronizationNotRunningError(id)
  }
  if (synchronization.lastNsr === null) {
    await failWith({ id, companyId }, new EmptyAfdFileError())
  }
  const finished = await synchronizationRepository.finish({
    id,
    companyId,
    status: 'succeeded'
  })
  return { savedRecords: finished?.savedRecords ?? 0 }
}

// Where the server reaches the device (the button without Ably, in local development), it runs the steps
// of the agent itself
const synchronize = async ({
  companyId,
  origin,
  message
}: {
  companyId: string
  origin: TSynchronizationOrigin
  message?: TSynchronizationRequestMessage
}): Promise<void> => {
  const { deviceCredentials } = await findCompany(companyId)
  await runSynchronization(
    {
      start: async (startMessage) =>
        await start({ companyId, origin, ...startMessage }),
      sendDevice: async (id, device) =>
        await receiveDevice({ id, companyId, device }),
      sendRecords: async (id, afd) =>
        await receiveRecords({ id, companyId, afd }),
      finish: async (id) => await finish({ id, companyId }),
      fail: async (id, failure) => await fail({ id, companyId, failure })
    },
    () => deviceModel.connect(deviceCredentials),
    message
  )
}

const notifyAgent = async (
  companyId: string,
  message: TSynchronizationRequestMessage
): Promise<void> => {
  const channel = getSynchronizationChannel(companyId)
  let isConnected: boolean
  try {
    isConnected = await realtimeService.hasPresence(channel)
  } catch (error) {
    throw new SynchronizationRequestError(error)
  }
  if (!isConnected) throw new SynchronizationAgentOfflineError()
  try {
    await realtimeService.publish(
      channel,
      SYNCHRONIZATION_REQUEST_EVENT,
      message
    )
  } catch (error) {
    throw new SynchronizationRequestError(error)
  }
}

// The app on Vercel doesn't reach the device, so it asks the agent at the store through Ably, and the client
// follows the run by the id of the request (#206)
const request = async ({
  companyId,
  ...input
}: {
  companyId: string
  kind?: unknown
  start?: unknown
  end?: unknown
}): Promise<{ requestId: string }> => {
  const parsedRequest = synchronizationRequestSchema.parse(input)
  const { deviceCredentials } = await findCompany(companyId)
  assertPeriod(parsedRequest, findSyncStartDate(deviceCredentials))
  await interruptStale(companyId)
  if (await synchronizationRepository.hasRunning(companyId)) {
    throw new SynchronizationRunningError()
  }
  const message = { requestId: randomUUID(), request: parsedRequest }
  if (realtimeService.isConfigured()) await notifyAgent(companyId, message)
  else await synchronize({ companyId, origin: 'manual', message })
  return { requestId: message.requestId }
}

const findRequest = async (input: {
  companyId: string
  requestId: string
}): Promise<Synchronization | null> =>
  await synchronizationRepository.findByRequestId(
    requestStatusSchema.parse(input)
  )

// The agent only listens to the channel of its own company and only says it is there (#206)
// The agent checks each of its addresses when it starts, so its log names the company it reached (#308)
const checkAgent = async (companyId: string): Promise<TAgentCheck> => {
  const { name } = await companyModel.findUniqueById(companyId)
  return { companyName: name }
}

const testAgentConnection = async (input: {
  companyId: string
}): Promise<TAgentConnectionTest> => {
  const { companyId } = companyReferenceSchema.parse(input)
  const token = await synchronizationTokenModel.findSummary(companyId)
  const isRealtimeConfigured = realtimeService.isConfigured()
  let isConnected: boolean | null = null
  if (token && isRealtimeConfigured) {
    try {
      isConnected = await realtimeService.hasPresence(
        getSynchronizationChannel(companyId)
      )
    } catch (error) {
      throw new SynchronizationRequestError(error)
    }
  }
  return {
    hasToken: !!token,
    isRealtimeConfigured,
    isConnected,
    lastContactAt: token?.lastUsedAt ?? null
  }
}

const createRealtimeToken = async (
  companyId: string
): Promise<TRealtimeToken> => {
  if (!realtimeService.isConfigured()) throw new RealtimeNotConfiguredError()
  const channel = getSynchronizationChannel(companyId)
  const tokenRequest = await realtimeService.createTokenRequest({
    clientId: AGENT_CLIENT_ID,
    capability: { [channel]: ['subscribe', 'presence'] },
    ttl: REALTIME_TOKEN_TTL_MINUTES * 60 * 1000
  })
  return { channel, tokenRequest }
}

const findHistory = async (companyId: string): Promise<Synchronization[]> =>
  await synchronizationRepository.findManyByCompanyId({
    companyId,
    limit: SYNCHRONIZATION_HISTORY_LIMIT
  })

// The status says whether the agent reaches the device, so an imported file neither hides its last error nor
// clears the overdue warning (#207)
const findStatus = async (
  companyId: string
): Promise<TSynchronizationSummary> => {
  const origins = DEVICE_SYNCHRONIZATION_ORIGINS
  const [[last = null], lastSucceeded] = await Promise.all([
    synchronizationRepository.findManyByCompanyId({
      companyId,
      limit: 1,
      origins
    }),
    synchronizationRepository.findLastSucceeded({ companyId, origins })
  ])
  return { last, lastSucceededAt: lastSucceeded?.finishedAt ?? null }
}

type TResolvedCodes = {
  typesByCode: Map<string, Pick<JustificationType, 'id'>>
  codeMappings: TInputData<JustificationCodeMapping>[]
  unknownCodes: string[]
  types: Pick<JustificationType, 'id' | 'name'>[]
}

// A code is resolved by the user's choice in this import, then by the choice of an earlier one,
// then by a type named like the code. The choices are saved, so each code is asked only once (#98)
const resolveCodes = async ({
  codes,
  format,
  companyId,
  resolutions
}: {
  codes: string[]
  format: TTimeCardReportFormat
  companyId: string
  resolutions: z.infer<typeof importFileSchema>['resolutions']
}): Promise<TResolvedCodes> => {
  const [savedTypes, mappings] = await Promise.all([
    justificationTypeModel.findManyByCompanyId(companyId),
    justificationCodeMappingRepository.findManyByFormat({ companyId, format })
  ])
  const savedTypesById = new Map(savedTypes.map((type) => [type.id, type]))
  // A report code spelled exactly like a type name needs no question, so the match is case-sensitive like the codes (FOLGA is not Folga)
  const savedTypesByName = new Map(savedTypes.map((type) => [type.name, type]))
  const mappedTypeIds = new Map(
    mappings.map(({ code, typeId }) => [code, typeId])
  )
  const findSavedType = (code: string): JustificationType | undefined => {
    const typeId = mappedTypeIds.get(code)
    return typeId ? savedTypesById.get(typeId) : savedTypesByName.get(code)
  }

  const typesByCode: TResolvedCodes['typesByCode'] = new Map()
  const codeMappings: TResolvedCodes['codeMappings'] = []
  const unknownCodes: string[] = []
  for (const code of codes) {
    const typeId = resolutions[code]
    if (!typeId) {
      const type = findSavedType(code)
      if (type) typesByCode.set(code, type)
      else unknownCodes.push(code)
      continue
    }
    const type = savedTypesById.get(typeId)
    if (!type) {
      throw new NotFoundError({
        message: 'O tipo de justificativa não foi encontrado.',
        cause: `JustificationType ${typeId} not found in company ${companyId}`
      })
    }
    typesByCode.set(code, type)
    codeMappings.push({ companyId, format, code, typeId })
  }
  return {
    typesByCode,
    codeMappings,
    unknownCodes,
    types: savedTypes.map(({ id, name }) => ({ id, name }))
  }
}

// The report's motives become the company's reasons the same way the codes become types, so each
// motive is asked only once (#67)
const resolvePunchReasons = async ({
  motives,
  format,
  companyId,
  resolutions
}: {
  motives: TReportMotive[]
  format: TTimeCardReportFormat
  companyId: string
  resolutions: TMotiveResolutions
}): Promise<
  ReturnType<typeof resolveMotives> & {
    reasons: PunchReason[]
    reasonMappings: TInputData<PunchReasonMapping>[]
  }
> => {
  const [reasons, mappings] = await Promise.all([
    punchReasonModel.findManyByCompanyId(companyId),
    punchReasonMappingRepository.findManyByFormat({ companyId, format })
  ])
  const chosenIds = Object.values(resolutions).flatMap((ids) =>
    Object.values(ids ?? {})
  )
  const missingId = chosenIds.find((id) =>
    reasons.every((reason) => reason.id !== id)
  )
  if (missingId) {
    throw new PunchReasonNotFoundError(
      `PunchReason ${missingId} not found in company ${companyId}`
    )
  }
  const resolved = resolveMotives({ motives, reasons, mappings, resolutions })
  return {
    ...resolved,
    reasons,
    reasonMappings: resolved.chosen.map(({ treatment, motive, reasonId }) => ({
      companyId,
      format,
      treatment,
      motive,
      reasonId
    }))
  }
}

const findUnknownHolidays = async (
  companyId: string,
  dates: string[]
): Promise<string[]> => {
  if (dates.length === 0) return []
  const holidays = await holidayModel.findManyByCompanyId(companyId)
  return dates.filter((date) => !findHolidayOnDate(date, holidays))
}

const toCompanyUpdate = ({
  id,
  registration = null
}: z.infer<typeof companyUpdateSchema>): {
  id: string
  registration: string | null
} => ({ id, registration })

const isSameJustification = (
  justification: TInputData<Justification>,
  other: Justification
): boolean =>
  justification.typeId === other.typeId &&
  justification.startDate === other.startDate &&
  justification.endDate === other.endDate &&
  justification.startTime === other.startTime &&
  justification.endTime === other.endTime

const importFile = async ({
  file,
  format,
  company,
  actor,
  resolutions,
  motiveResolutions
}: TFileSynchronizationParams): Promise<TFileImportResult> => {
  const validInput = importFileSchema.parse({
    resolutions,
    motiveResolutions
  })
  const [report, users] = await Promise.all([
    timeCardReportModel.read(format, file),
    // The users come from the last synchronization, since the server doesn't reach the device (#196)
    userModel.findManyByCompanyId(company.id)
  ])
  const matches = matchUsers(users, report.users)
  const reportJustifications = report.justifications.filter(({ userName }) =>
    matches.has(userName)
  )

  const reportCodes = new Set(reportJustifications.map(({ code }) => code))
  const [codes, punchReasons, unknownHolidays] = await Promise.all([
    resolveCodes({
      codes: reportCodes.values().toArray(),
      format,
      companyId: company.id,
      resolutions: validInput.resolutions
    }),
    resolvePunchReasons({
      motives: collectMotives({
        punchRecords: report.punchRecords,
        disregardedRecords: report.disregardedRecords,
        matches,
        format
      }),
      format,
      companyId: company.id,
      resolutions: validInput.motiveResolutions
    }),
    findUnknownHolidays(company.id, report.holidays)
  ])
  if (
    codes.unknownCodes.length > 0 ||
    punchReasons.unknownMotives.length > 0 ||
    unknownHolidays.length > 0
  ) {
    return {
      status: 'unresolved',
      unknownCodes: codes.unknownCodes,
      types: codes.types,
      unknownMotives: punchReasons.unknownMotives,
      reasons: punchReasons.reasons.map(
        ({ id, name, inclusion, disregard }) => ({
          id,
          name,
          inclusion,
          disregard
        })
      ),
      unknownHolidays
    }
  }

  const { startDate, endDate } = report.period
  const matchedUsers = matches.values().toArray()
  const savedJustifications =
    await justificationRepository.findManyInPeriodByUserIds({
      userIds: matchedUsers.map(({ id }) => id),
      initialDate: startDate,
      finalDate: endDate
    })

  const [savedPatterns, savedAssignments] = await Promise.all([
    shiftPatternModel.findManyByCompanyId(company.id),
    shiftAssignmentModel.findManyByUserIds(matchedUsers.map(({ id }) => id))
  ])
  const { shiftPatterns, shiftAssignments } = getShiftPatternsToImport({
    companyId: company.id,
    reportSchedules: report.schedules,
    matches,
    savedPatterns,
    savedAssignments
  })

  let skippedJustifications = 0
  const justificationsToCreate: TInputData<Justification>[] = []
  for (const { userName, code, ...period } of reportJustifications) {
    const user = matches.get(userName)!
    const { userId, typeId, startDate, endDate, startTime, endTime, note } =
      justificationCreateSchema.parse({
        ...period,
        companyId: company.id,
        userId: user.id,
        typeId: codes.typesByCode.get(code)?.id
      })
    const justification = {
      userId,
      typeId,
      startDate,
      endDate,
      startTime,
      endTime,
      note
    }
    const overlapping = findOverlappingJustification(
      justification,
      savedJustifications.filter(({ userId }) => userId === user.id)
    )
    if (!overlapping) {
      justificationsToCreate.push(justification)
      continue
    }
    if (!isSameJustification(justification, overlapping)) {
      skippedJustifications++
    }
  }

  const findReasonText = (treatment: TPunchTreatment, motive: string): string =>
    punchReasons.reasonsByMotive.get(`${treatment}|${getMotiveKey(motive)}`)!
      .name
  const toTreatedPunch = (
    employeeName: string,
    datetime: Date,
    treatment: TPunchTreatment,
    motive: string
  ): { companyId: string; pis: string; datetime: Date; reason: string } => ({
    companyId: company.id,
    pis: matches.get(employeeName)!.pis,
    datetime,
    reason: findReasonText(treatment, motive)
  })
  const savedRecords =
    matchedUsers.length > 0
      ? await punchRecordModel.findManyByPisList({
          companyId: company.id,
          pisList: matchedUsers.map(({ pis }) => pis)
        })
      : []
  const legacyReason = getImportedPunchReason(format)
  const punchRecordPlan = planPunchRecords({
    included: report.punchRecords
      .filter(
        ({ afdDatetime, userName }) => !afdDatetime && matches.has(userName)
      )
      .map((record) =>
        toTreatedPunch(
          record.userName,
          record.datetime,
          'inclusion',
          getIncludedMotive(record, format)
        )
      ),
    disregarded: report.disregardedRecords
      .filter(({ userName }) => matches.has(userName))
      .map((record) =>
        toTreatedPunch(
          record.userName,
          record.datetime,
          'disregard',
          getDisregardedMotive(record, format)
        )
      ),
    savedRecords,
    legacyReason
  })
  // The import is a treatment too, so the history names the member who imported (#197)
  const toEvent = (
    event: Omit<TPunchRecordEventData, 'source' | 'actorId' | 'actorName'>
  ): TPunchRecordEventData => ({
    ...event,
    source: 'import',
    actorId: actor.id,
    actorName: actor.name
  })
  const savedById = new Map(savedRecords.map((record) => [record.id, record]))
  const disregardedAt = new Date()

  const employments = await userEmploymentRepository.findManyByUserIds(
    matchedUsers.map(({ id }) => id)
  )
  const previousDismissals = new Map(
    employments.map(({ userId, dismissalDate }) => [userId, dismissalDate])
  )
  const usersToUpdate = getUsersToUpdate(
    matches,
    report.users,
    previousDismissals
  )
  const usersById = new Map(matchedUsers.map((user) => [user.id, user]))
  const typeNames = new Map(codes.types.map(({ id, name }) => [id, name]))
  const patternNames = new Map(savedPatterns.map(({ id, name }) => [id, name]))
  const source = 'import'
  const updatedCompany = await synchronizationRepository.importFile(
    {
      company:
        company.registration === report.company.registration
          ? null
          : toCompanyUpdate(
              companyUpdateSchema.parse({
                id: company.id,
                registration: report.company.registration
              })
            ),
      users: usersToUpdate,
      punchRecords: punchRecordPlan.create.map((record) => {
        const {
          companyId,
          pis,
          datetime,
          reason = null
        } = createIncludedSchema.parse(record)
        return {
          data: { companyId, pis, datetime, reason, origin: 'included' },
          event: toEvent({ action: 'include', datetime, reason })
        }
      }),
      treatedPunchRecords: [
        ...punchRecordPlan.updateReasons.map(({ id, reason }) => ({
          id,
          data: { reason },
          event: toEvent({
            action: 'update',
            datetime: savedById.get(id)!.datetime,
            reason,
            previousReason: legacyReason
          })
        })),
        ...punchRecordPlan.disregard.map(({ id, reason }) => ({
          id,
          data: { disregardedAt, disregardReason: reason },
          event: toEvent({
            action: 'disregard',
            datetime: savedById.get(id)!.datetime,
            reason
          })
        }))
      ],
      shiftPatterns: shiftPatterns.map((shiftPattern) => ({
        ...shiftPattern,
        companyId: company.id
      })),
      shiftAssignments,
      codeMappings: codes.codeMappings,
      reasonMappings: punchReasons.reasonMappings,
      justifications: justificationsToCreate
    },
    {
      users: usersToUpdate.map(({ id, ...fields }) => {
        const user = usersById.get(id)!
        return buildUserEvent({
          actor,
          before: { user },
          after: { user: { ...user, ...fields } },
          source
        })
      }),
      shiftPattern: (shiftPattern) => {
        patternNames.set(shiftPattern.id, shiftPattern.name)
        return buildShiftPatternEvent({
          actor,
          action: 'create',
          after: shiftPattern,
          source
        })
      },
      replacedAssignments: ({ removed, ended }) => [
        ...removed.map((assignment) => {
          const shiftPatternName =
            patternNames.get(assignment.shiftPatternId) ?? ''
          return buildAssignmentEvent({
            actor,
            companyId: company.id,
            action: 'remove',
            shiftPatternName,
            before: { assignment, shiftPatternName },
            source
          })
        }),
        ...ended.map(({ before, after }) => {
          const shiftPatternName = patternNames.get(after.shiftPatternId) ?? ''
          return buildAssignmentEvent({
            actor,
            companyId: company.id,
            action: 'update',
            shiftPatternName,
            before: { assignment: before, shiftPatternName },
            after,
            source
          })
        })
      ],
      shiftAssignment: (assignment) =>
        buildAssignmentEvent({
          actor,
          companyId: company.id,
          action: 'create',
          shiftPatternName: patternNames.get(assignment.shiftPatternId) ?? '',
          after: assignment,
          source
        }),
      justifications: (created) =>
        created.map((justification) =>
          buildJustificationEvent({
            actor,
            companyId: company.id,
            action: 'create',
            typeName: typeNames.get(justification.typeId) ?? '',
            after: justification,
            source
          })
        )
    }
  )
  // The report may fill the CPF of an employee the device saved without one
  await accountModel.createEmployeeAccounts(company.id)

  return {
    status: 'imported',
    company: updatedCompany ?? company,
    skippedJustifications,
    skippedDisregards: punchRecordPlan.skippedDisregards
  }
}

export const synchronizationModel = {
  loadCompanyChanges,
  synchronizeCompany,
  saveStartDate,
  start,
  receiveDevice,
  receiveRecords,
  finish,
  fail,
  findDevices,
  startAfdFile,
  confirmDeviceSwap,
  rejectDeviceSwap,
  finishAfdFile,
  synchronize,
  request,
  findRequest,
  checkAgent,
  createRealtimeToken,
  testAgentConnection,
  findHistory,
  findStatus,
  importFile
}
