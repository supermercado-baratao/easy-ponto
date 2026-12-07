import { createHash } from 'node:crypto'

import type { DeviceCredentials } from '@/infra/database/types'
import {
  AfdGapError,
  AfdMarkerChangedError,
  AfdMarkerMissingError
} from '@/models/synchronization/errors'

import type { TAfdSequenceRecord } from '../types'
import { getRecordLines } from './runner'

export const hashRecord = (line: string): string =>
  createHash('sha256').update(line).digest('hex')

export const parseSequence = (afd: string): TAfdSequenceRecord[] =>
  getRecordLines(afd).map((line) => ({ nsr: Number(line.slice(0, 9)), line }))

// The batch starts with the last record received, so a device restarted or replaced is caught before
// anything is saved, and each NSR must follow the previous one: no record is ever skipped (#196)
export const checkSequence = (
  records: TAfdSequenceRecord[],
  {
    lastNsr,
    lastRecordHash
  }: Pick<DeviceCredentials, 'lastNsr' | 'lastRecordHash'>
): void => {
  if (lastNsr !== null) {
    const [first] = records
    if (!first || first.nsr !== lastNsr)
      throw new AfdMarkerMissingError(lastNsr)
    if (hashRecord(first.line) !== lastRecordHash) {
      throw new AfdMarkerChangedError(lastNsr)
    }
  }
  for (let index = 1; index < records.length; index++) {
    const from = records[index - 1].nsr
    const to = records[index].nsr
    if (to !== from + 1) throw new AfdGapError({ from, to })
  }
}
