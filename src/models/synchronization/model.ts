import { randomUUID } from 'node:crypto'

import { z } from 'zod'

import type {
  Company,
  Device,
  Synchronization,
  TInputData,
  User
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { KnownError, ValidationError } from '@/infra/errors'
import { realtimeService } from '@/infra/realtime'
import { accountModel } from '@/models/account/model'
import { companyModel } from '@/models/company/model'
import type {
  TCompanyChange,
  TDeviceCompanyField
} from '@/models/company/types'
import {
  DEVICE_COMPANY_FIELDS,
  diffDeviceCompany
} from '@/models/company/utils'
import { deviceModel } from '@/models/device/model'
import type {
  TDeviceCompany,
  TDeviceReference,
  TDeviceUser
} from '@/models/device/types'
import { createManyExistentsInAfdSchema } from '@/models/punch-record/schema'
import { recordRetentionModel } from '@/models/record-retention/model'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import { userModel } from '@/models/user/model'
import { deviceRepository } from '@/repositories/device-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { synchronizationRepository } from '@/repositories/synchronization-repository'

import {
  assertNoMissingCpf,
  filterAfterDate,
  filterBeforeDate,
  filterDiscardedRecords,
  getFormerUsersToCreate,
  mapParsedAfdToPunchRecordCreateMany,
  parseAfd,
  parseAfdEmployeeRecords
} from './_utils/afd'
import { hasPisPunch, isAfdRecordLine } from './_utils/afd-file'
import {
  checkPeriodSequence,
  checkSequence,
  findFileMarker,
  findPeriodMarker,
  hashRecord,
  parseSequence
} from './_utils/nsr'
import { importFile, reviewFile } from './_utils/report-import'
import { runSynchronizations } from './_utils/runner'
import {
  mapDeviceUserToUser,
  mapMatchedUserFields,
  matchDeviceUsers
} from './_utils/user'
import {
  AfdFileSerialNumberMissingError,
  AfdFileSerialNumberUnknownError,
  AfdLayoutError,
  DeviceCompanyMissingError,
  DeviceSerialNumberTakenError,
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
  deviceSwapSchema,
  failSchema,
  receiveDeviceSchema,
  receiveRecordsSchema,
  requestedDeviceSchema,
  requestStatusSchema,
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
  TCompanySynchronizationParams,
  TRealtimeToken,
  TSynchronizationDevice,
  TSynchronizationFailure,
  TSynchronizationOrigin,
  TSynchronizationPeriod,
  TSynchronizationRequest,
  TSynchronizationRequestMessage,
  TSynchronizationRunDevice,
  TSynchronizationStart,
  TSynchronizationStatusSummary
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

// The server doesn't reach the device, so the company data is the one of its last synchronization (#196).
// Without a chosen device, the first one with a copy answers
const loadSavedAndDeviceCompany = async ({
  companyId,
  deviceId
}: TCompanySynchronizationParams): Promise<[Company, TDeviceCompany]> => {
  const [company, devices] = await Promise.all([
    companyModel.findUniqueById(companyId),
    deviceModel.findRequested(companyId, deviceId)
  ])
  const deviceCompany = devices.find(
    (device) => device.deviceCompany
  )?.deviceCompany
  if (!deviceCompany) throw new DeviceCompanyMissingError()
  return [company, deviceCompany]
}

const loadCompanyChanges = async (
  params: TCompanySynchronizationParams
): Promise<TCompanyChange[]> => {
  const [company, deviceCompany] = await loadSavedAndDeviceCompany(params)
  return diffDeviceCompany(company, deviceCompany)
}

// The device has no registration, so the saved one is kept like every field the user chose to keep
const synchronizeCompany = async ({
  fields = DEVICE_COMPANY_FIELDS,
  companyId,
  deviceId
}: TCompanySynchronizationParams & {
  fields?: readonly TDeviceCompanyField[]
}): Promise<Company> => {
  const input = companySynchronizationSchema.parse({ fields })
  const [company, deviceCompany] = await loadSavedAndDeviceCompany({
    companyId,
    deviceId
  })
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

// A device of Portaria 671 returns no PIS and an older one may return no CPF, so a document it doesn't have
// keeps the saved one (#340)
const saveDeviceUsers = async (
  deviceUsers: TDeviceUser[],
  { id: deviceId, companyId }: Device
): Promise<void> => {
  const [foundUsers, deviceIdsByUser] = await Promise.all([
    userModel.findManyByCompanyId(companyId),
    deviceModel.findDeviceIdsByUser(companyId)
  ])
  const { matched, unmatched } = matchDeviceUsers(deviceUsers, foundUsers)
  assertNoMissingCpf(unmatched, foundUsers)

  const usersToUpdate: (Partial<TInputData<User>> & { id: string })[] =
    matched.map(({ user, deviceUser }) =>
      mapMatchedUserFields(user, deviceUser, {
        isOnOtherDevice: (deviceIdsByUser[user.id] ?? []).some(
          (id) => id !== deviceId
        )
      })
    )
  const usersToCreate = mapDeviceUserToUser(unmatched, companyId)

  await Promise.all([
    usersToCreate.length > 0 && userModel.createMany(usersToCreate),
    usersToUpdate.length > 0 && userModel.updateMany(usersToUpdate)
  ])
  await deviceRepository.replaceUsers(deviceId, [
    ...new Set([...usersToUpdate, ...usersToCreate].map(({ id }) => id))
  ])

  await accountModel.createEmployeeAccounts(companyId)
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

const findSyncStartDate = ({
  syncStartDate
}: Pick<Device, 'syncStartDate'>): string => {
  if (!syncStartDate) throw new SynchronizationStartDateMissingError()
  return syncStartDate
}

// The punches before the start date are never saved, so a period before the one of every device would read nothing
const assertPeriod = (
  request: TSynchronizationRequest,
  devices: Device[]
): void => {
  if (request.kind !== 'period') return
  const [earliest] = devices
    .map((device) => findSyncStartDate(device))
    .toSorted((a, b) => a.localeCompare(b))
  if (request.start < earliest) {
    throw new SynchronizationPeriodBeforeStartError(earliest)
  }
  if (request.end > wallClockNow().format('YYYY-MM-DD')) {
    throw new SynchronizationPeriodFutureError()
  }
}

// Each device reads the part of the period since it came into use (#346)
const clampPeriod = (
  request: TSynchronizationRequest,
  syncStartDate: string
): TSynchronizationPeriod | null => {
  if (request.kind !== 'period') return null
  const { start, end } = request
  if (end < syncStartDate) {
    throw new SynchronizationPeriodBeforeStartError(syncStartDate)
  }
  if (end > wallClockNow().format('YYYY-MM-DD')) {
    throw new SynchronizationPeriodFutureError()
  }
  return { start: start < syncStartDate ? syncStartDate : start, end }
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

// The agent before #346 reads one device a run and doesn't name it, so each run gets the one waiting the longest
const findNextDevice = async ({
  companyId,
  deviceId,
  deviceIds
}: {
  companyId: string
  deviceId?: string
  deviceIds?: string[]
}): Promise<Device> => {
  const [devices, lastRuns] = await Promise.all([
    deviceModel.findRequested(companyId, deviceId),
    synchronizationRepository.findLastByDevice({
      companyId,
      origins: DEVICE_SYNCHRONIZATION_ORIGINS
    })
  ])
  const lastRunTimes = new Map(
    lastRuns.map((run) => [run.deviceId, run.createdAt.getTime()])
  )
  const requested = devices.filter(({ id }) => deviceIds?.includes(id))
  return (requested.length > 0 ? requested : devices).toSorted(
    (a, b) => (lastRunTimes.get(a.id) ?? 0) - (lastRunTimes.get(b.id) ?? 0)
  )[0]
}

// The devices the agent reads in a round, which a request may narrow to one (#346)
const findRunDevices = async (
  companyId: string
): Promise<TSynchronizationRunDevice[]> => {
  const devices = await deviceModel.findRequested(companyId)
  return devices.map(({ id, name }) => ({ id, name }))
}

// The run reads from the marker of the device registered at the address, and `receiveDevice` refuses another one
// before a record is read (#208)
const start = async (input: {
  companyId: string
  origin: TSynchronizationOrigin
  deviceId?: string
  deviceIds?: string[]
  requestId?: string
  request?: TSynchronizationRequest
}): Promise<TSynchronizationStart> => {
  const {
    companyId,
    deviceId,
    deviceIds,
    requestId = null,
    request
  } = startSchema.parse(input)
  const device = await findNextDevice({ companyId, deviceId, deviceIds })
  const connection = deviceModel.getConnection(device)
  const syncStartDate = findSyncStartDate(device)
  const period = clampPeriod(request, syncStartDate)
  await interruptStale(companyId)
  const synchronization = await synchronizationRepository.start({
    companyId,
    origin: input.origin,
    requestId,
    periodStart: period?.start ?? null,
    periodEnd: period?.end ?? null,
    deviceId: device.id
  })
  if (!synchronization) throw new SynchronizationRunningError()
  return {
    id: synchronization.id,
    connection,
    from: getStartPoint({ period, syncStartDate, lastNsr: device.lastNsr })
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

const findRunDevice = async ({
  id,
  deviceId,
  companyId
}: Synchronization): Promise<Device> => {
  const device =
    deviceId && (await deviceRepository.findUnique({ id: deviceId, companyId }))
  if (!device) throw new SynchronizationDeviceMissingError(id)
  return device
}

// The AEJ names the REP that recorded the punches, so the number of a new device is saved. Another number waits
// for the editor to confirm the swap, since the NSR restarts on a new device (#208), except the one of a device
// that is also active: only a wrong IP leads to it (#346)
const assertSameDevice = async (
  device: Device,
  serialNumber: string
): Promise<void> => {
  if (device.serialNumber === serialNumber) {
    if (device.pendingSerialNumber) {
      await deviceRepository.update(device, { pendingSerialNumber: null })
    }
    return
  }
  const devices = await deviceRepository.findManyByCompanyId(device.companyId)
  const known = devices.find((other) => other.serialNumber === serialNumber)
  if (known && known.deactivatedAt === null) {
    throw new DeviceSerialNumberTakenError({
      name: device.name,
      other: known.name,
      serialNumber
    })
  }
  if (!known && device.serialNumber === null) {
    await deviceRepository.update(device, {
      serialNumber,
      pendingSerialNumber: null
    })
    return
  }
  await deviceRepository.update(device, { pendingSerialNumber: serialNumber })
  throw new DeviceSwapPendingError({
    name: device.name,
    current: device.serialNumber,
    received: serialNumber
  })
}

const receiveDevice = async (input: {
  id: string
  companyId: string
  device: TSynchronizationDevice
}): Promise<void> => {
  const { id, companyId, device: received } = receiveDeviceSchema.parse(input)
  const synchronization = await findRunning({ id, companyId })
  try {
    const device = await findRunDevice(synchronization)
    await assertSameDevice(device, received.serialNumber)
    await deviceRepository.saveReadData(device.id, {
      identifier: received.identifier,
      deviceCompany: received.company
    })
    await saveDeviceUsers(received.users, device)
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
    const device = await findRunDevice(synchronization)
    const period = getPeriod(synchronization)
    const isFile = synchronization.origin === 'file'
    if (isFile) assertRecordLines(afd)
    if (device.identifier === 'cpf' && hasPisPunch(afd)) {
      throw new AfdLayoutError()
    }
    const records = parseSequence(afd)
    if (period || isFile) {
      checkPeriodSequence(records, synchronization.lastNsr)
    } else checkSequence(records, device)
    const last = records.at(-1)
    if (!last) return
    const [users, discards, savedNsrs] = await Promise.all([
      userModel.findManyByCompanyId(companyId),
      recordRetentionModel.findDiscards({ companyId, deviceId: device.id }),
      punchRecordRepository.findSavedNsrs({
        deviceId: device.id,
        firstNsr: records[0].nsr,
        lastNsr: last.nsr
      })
    ])
    // A saved punch already has its employee, whose document may have been corrected since, so reading it
    // again must not create someone for the old one (#340)
    const keptRecords = filterDiscardedRecords(
      parseAfd(afd).filter(({ nsr }) => !savedNsrs.has(nsr)),
      discards
    )
    const parsedAfd = filterAfterDate(
      filterBeforeDate(keptRecords, period?.start ?? device.syncStartDate),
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
      deviceId: device.id,
      users: [...users, ...formerUsers]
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

// The AFD holds no number of the device it came from, so the editor types the serial number of one of the
// company's devices, like the name of a repository GitHub asks before removing it: the NSR marker only
// means something within one device, and only a device the agent reached has a serial number to type (#207, #208)
const startAfdFile = async (input: {
  companyId: string
  serialNumber: string
}): Promise<{ id: string }> => {
  const { companyId, serialNumber } = startAfdFileSchema.parse(input)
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
  reference: TDeviceReference
): Promise<{ device: Device; serialNumber: string }> => {
  const device = await deviceModel.findUnique(reference)
  const { pendingSerialNumber: serialNumber } = device
  if (!serialNumber) throw new DeviceSwapNotPendingError()
  return { device, serialNumber }
}

// A running synchronization reads from the marker of the previous device, so the swap waits for it to end
const confirmDeviceSwap = async (input: TDeviceReference): Promise<Device> => {
  const reference = deviceSwapSchema.parse(input)
  const { device, serialNumber } = await findPendingSwap(reference)
  const { companyId } = reference
  await interruptStale(companyId)
  if (await synchronizationRepository.hasRunning(companyId)) {
    throw new SynchronizationRunningError()
  }
  const devices = await deviceRepository.findActiveByCompanyId(companyId)
  const other = devices.find((active) => active.serialNumber === serialNumber)
  if (other) {
    throw new DeviceSerialNumberTakenError({
      name: device.name,
      other: other.name,
      serialNumber
    })
  }
  return await deviceRepository.swap(device, serialNumber)
}

const rejectDeviceSwap = async (input: TDeviceReference): Promise<void> => {
  const { device } = await findPendingSwap(deviceSwapSchema.parse(input))
  await deviceRepository.update(device, { pendingSerialNumber: null })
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

// Where the server reaches the devices (the button without Ably, in local development), it runs the steps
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
  const devices = await deviceModel.findRequested(companyId)
  await runSynchronizations(
    {
      findDevices: async () => await findRunDevices(companyId),
      start: async (startMessage) =>
        await start({ companyId, origin, ...startMessage }),
      sendDevice: async (id, device) =>
        await receiveDevice({ id, companyId, device }),
      sendRecords: async (id, afd) =>
        await receiveRecords({ id, companyId, afd }),
      finish: async (id) => await finish({ id, companyId }),
      fail: async (id, failure) => await fail({ id, companyId, failure })
    },
    (_connection, deviceId) =>
      deviceModel.connect(devices.find(({ id }) => id === deviceId)!),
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

// The app on Vercel doesn't reach the devices, so it asks the agent at the store through Ably, and the client
// follows the runs by the id of the request (#206)
const request = async ({
  companyId,
  deviceId,
  ...input
}: {
  companyId: string
  deviceId?: string
  kind?: unknown
  start?: unknown
  end?: unknown
}): Promise<{ requestId: string; devices: TSynchronizationRunDevice[] }> => {
  const parsedRequest = synchronizationRequestSchema.parse(input)
  const requested = await deviceModel.findRequested(
    companyId,
    requestedDeviceSchema.parse(deviceId)
  )
  for (const device of requested) findSyncStartDate(device)
  assertPeriod(parsedRequest, requested)
  // A period before a device came into use has nothing to read on it
  const devices = requested.filter(
    ({ syncStartDate }) =>
      parsedRequest.kind === 'new' || syncStartDate! <= parsedRequest.end
  )
  await interruptStale(companyId)
  if (await synchronizationRepository.hasRunning(companyId)) {
    throw new SynchronizationRunningError()
  }
  const message = {
    requestId: randomUUID(),
    request: parsedRequest,
    deviceIds: devices.map(({ id }) => id)
  }
  if (realtimeService.isConfigured()) await notifyAgent(companyId, message)
  else {
    try {
      await synchronize({ companyId, origin: 'manual', message })
    } catch (error) {
      // With several devices, the client reads what happened on each one
      if (devices.length === 1) throw error
    }
  }
  return {
    requestId: message.requestId,
    devices: devices.map(({ id, name }) => ({ id, name }))
  }
}

const findRequest = async (input: {
  companyId: string
  requestId: string
}): Promise<Synchronization[]> =>
  await synchronizationRepository.findManyByRequestId(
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

// The status says whether the agent reaches each device, so an imported file neither hides its last error nor
// clears the overdue warning (#207)
const findStatuses = async (
  companyId: string
): Promise<TSynchronizationStatusSummary[]> => {
  const origins = DEVICE_SYNCHRONIZATION_ORIGINS
  const [devices, lastRuns, lastSucceeded] = await Promise.all([
    deviceModel.findActiveSummaries(companyId),
    synchronizationRepository.findLastByDevice({ companyId, origins }),
    synchronizationRepository.findLastByDevice({
      companyId,
      origins,
      status: 'succeeded'
    })
  ])
  return devices.map((device) => ({
    device,
    last: lastRuns.find(({ deviceId }) => deviceId === device.id) ?? null,
    lastSucceededAt:
      lastSucceeded.find(({ deviceId }) => deviceId === device.id)
        ?.finishedAt ?? null
  }))
}

export const synchronizationModel = {
  loadCompanyChanges,
  synchronizeCompany,
  findRunDevices,
  start,
  receiveDevice,
  receiveRecords,
  finish,
  fail,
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
  findStatuses,
  reviewFile,
  importFile
}
