import { KnownError } from '@/infra/errors'
import type { TDeviceAdapter, TDeviceConnection } from '@/models/device/types'

import type {
  TSynchronizationClient,
  TSynchronizationFailure,
  TSynchronizationRequestMessage
} from '../types'

// Keeps each request well below the 4.5 MB body limit of Vercel, even on the first synchronization (#196)
export const AFD_LINES_PER_BATCH = 5000

// The NSR records only: the header (type 1), the trailer (type 9) and the signature have no sequence
const RECORD_LINE = /^(?!000000000)\d{9}[2-7]/

export const getRecordLines = (afd: string): string[] =>
  afd
    .split('\n')
    .map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))
    .filter((line) => RECORD_LINE.test(line))

// Each batch starts with the last record of the previous one, the marker the app checks it against
export const splitIntoBatches = (
  lines: string[],
  size = AFD_LINES_PER_BATCH
): string[][] => {
  const batches: string[][] = []
  for (let start = 0; start < lines.length; start += size) {
    batches.push([
      ...(start > 0 ? [lines[start - 1]] : []),
      ...lines.slice(start, start + size)
    ])
  }
  return batches
}

const toFailure = (error: unknown): TSynchronizationFailure =>
  error instanceof KnownError
    ? { message: error.message, action: error.action }
    : {
        message: 'Um erro inesperado interrompeu a sincronização.',
        action: 'Se o erro continuar, entre em contato com o suporte.'
      }

const toDateQuery = (
  date: string
): { day: number; month: number; year: number } => {
  const [year, month, day] = date.split('-').map(Number)
  return { day, month, year }
}

// The same steps for the agent at the store, through the API, and for the server, which calls the
// model directly where it reaches the device (#196)
export const runSynchronization = async (
  client: TSynchronizationClient,
  connect: (connection: TDeviceConnection) => TDeviceAdapter,
  message?: TSynchronizationRequestMessage
): Promise<void> => {
  const { id, connection, from } = await client.start(message)
  try {
    const device = connect(connection)
    const [users, company, serialNumber, identifier] = await Promise.all([
      device.loadUsers(),
      device.loadCompany(),
      device.loadSerialNumber(),
      device.loadIdentifier()
    ])
    await client.sendDevice(id, {
      users,
      company,
      serialNumber,
      identifier
    })
    const afd = await device.loadAfd(
      'nsr' in from
        ? { initialNsr: from.nsr }
        : { initialDate: toDateQuery(from.date) }
    )
    const batches = splitIntoBatches(getRecordLines(afd))
    // With a marker, even an empty answer goes to the app, which refuses it: the device lost the record
    if (batches.length === 0 && 'nsr' in from) batches.push([])
    for (const batch of batches) await client.sendRecords(id, batch.join('\n'))
    await client.finish(id)
  } catch (error) {
    try {
      await client.fail(id, toFailure(error))
    } catch {
      // A step the app refused is already saved as failed, so it refuses this call too
    }
    throw error
  }
}
