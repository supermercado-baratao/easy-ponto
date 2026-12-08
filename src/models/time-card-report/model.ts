import { secullumAdapter } from './adapters/secullum/adapter'
import { ReportFileTooLargeError } from './errors'
import { formatSchema } from './schema'
import type {
  TTimeCardReport,
  TTimeCardReportAdapter,
  TTimeCardReportFormat
} from './types'
import { isReportFileTooLarge } from './utils'

const ADAPTERS: Record<TTimeCardReportFormat, TTimeCardReportAdapter> = {
  secullum: secullumAdapter
}

const read = async (
  format: TTimeCardReportFormat,
  file: File
): Promise<TTimeCardReport> => {
  if (isReportFileTooLarge(file)) throw new ReportFileTooLargeError()
  return await ADAPTERS[formatSchema.parse(format)].read(file)
}

export const timeCardReportModel = {
  read
}
