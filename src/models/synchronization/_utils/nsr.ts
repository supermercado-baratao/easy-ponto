import { createHash } from 'node:crypto'

import type { Device } from '@/infra/database/types'
import {
  AfdGapError,
  AfdMarkerChangedError,
  AfdMarkerMissingError
} from '@/models/synchronization/errors'

import type { TAfdSequenceRecord, TSynchronizationPeriod } from '../types'
import { getRecordLines } from './runner'

type TMarker = Pick<Device, 'lastNsr' | 'lastRecordHash'>

export const hashRecord = (line: string): string =>
  createHash('sha256').update(line).digest('hex')

export const parseSequence = (afd: string): TAfdSequenceRecord[] =>
  getRecordLines(afd).map((line) => ({ nsr: Number(line.slice(0, 9)), line }))

// Every record of the AFD has the date it was written after its type, as ddmmyyyy or, in the layout of
// Portaria 671, as yyyy-mm-dd (#340)
export const getRecordDate = (line: string): string =>
  line[14] === '-'
    ? line.slice(10, 20)
    : `${line.slice(14, 18)}-${line.slice(12, 14)}-${line.slice(10, 12)}`

const checkContiguous = (records: TAfdSequenceRecord[]): void => {
  for (let index = 1; index < records.length; index++) {
    const from = records[index - 1].nsr
    const to = records[index].nsr
    if (to !== from + 1) throw new AfdGapError({ from, to })
  }
}

// The batch starts with the last record received, so a device restarted or replaced is caught before
// anything is saved, and each NSR must follow the previous one: no record is ever skipped (#196)
export const checkSequence = (
  records: TAfdSequenceRecord[],
  { lastNsr, lastRecordHash }: TMarker
): void => {
  if (lastNsr !== null) {
    const [first] = records
    if (!first || first.nsr !== lastNsr)
      throw new AfdMarkerMissingError(lastNsr)
    if (hashRecord(first.line) !== lastRecordHash) {
      throw new AfdMarkerChangedError(lastNsr)
    }
  }
  checkContiguous(records)
}

// A period starts anywhere in the AFD, so only the batches after the first one of the run start with the
// last record received (#206)
export const checkPeriodSequence = (
  records: TAfdSequenceRecord[],
  previousNsr: number | null
): void => {
  const [first] = records
  if (first && previousNsr !== null && first.nsr !== previousNsr) {
    throw new AfdGapError({ from: previousNsr, to: first.nsr })
  }
  checkContiguous(records)
}

const findMovedMarker = (
  records: TAfdSequenceRecord[],
  { lastNsr, lastRecordHash }: TMarker,
  isCovered: (record: TAfdSequenceRecord) => boolean
): TMarker | null => {
  if (lastNsr === null) return null
  const markerIndex = records.findIndex(({ nsr }) => nsr === lastNsr)
  if (markerIndex === -1) return null
  if (hashRecord(records[markerIndex].line) !== lastRecordHash) {
    throw new AfdMarkerChangedError(lastNsr)
  }
  let index = markerIndex
  while (index + 1 < records.length && isCovered(records[index + 1])) index++
  if (index === markerIndex) return null
  const { nsr, line } = records[index]
  return { lastNsr: nsr, lastRecordHash: hashRecord(line) }
}

// The punches outside the period aren't saved, so the marker only moves over the records that follow it
// without a gap and fall inside the period: anything it passed would never be read again (#206)
export const findPeriodMarker = (
  records: TAfdSequenceRecord[],
  marker: TMarker,
  { start, end }: TSynchronizationPeriod
): TMarker | null =>
  findMovedMarker(records, marker, ({ line }) => {
    const date = getRecordDate(line)
    return date >= start && date <= end
  })

// A file starts anywhere in the AFD, so the marker only moves when the file holds its record, and the
// sequence check already makes every record after it follow without a gap (#207)
export const findFileMarker = (
  records: TAfdSequenceRecord[],
  marker: TMarker
): TMarker | null => findMovedMarker(records, marker, () => true)
