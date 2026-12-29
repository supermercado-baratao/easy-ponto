// The browser checks the file too, so these live here instead of in `afd.ts`, which the client doesn't need
// The layout before Portaria 671, with the PIS, and the one of Portaria 671, with the CPF (#340)
export const PIS_PUNCH_RECORD_LENGTH = 38

const CPF_PUNCH_RECORD_LENGTH = 50

export const EMPLOYEE_RECORD_TYPE = '5'

export const PIS_EMPLOYEE_RECORD_LENGTH = 106

export const CPF_EMPLOYEE_RECORD_LENGTH = 118

const PUNCH_RECORD_TYPE = '3'

// Type 7 is the punch of a REP-P, which no device adapter reads yet
export const PUNCH_RECORD_TYPES: readonly string[] = [PUNCH_RECORD_TYPE, '7']

const RECORD_LINE = /^(?!000000000)\d{9}[2-7]/

const HEADER_LINE = /^0{9}1/

const TRAILER_LINE = /^9{9}/

const RECORD_LENGTHS: Record<string, readonly number[]> = {
  [PUNCH_RECORD_TYPE]: [PIS_PUNCH_RECORD_LENGTH, CPF_PUNCH_RECORD_LENGTH],
  [EMPLOYEE_RECORD_TYPE]: [
    PIS_EMPLOYEE_RECORD_LENGTH,
    CPF_EMPLOYEE_RECORD_LENGTH
  ]
}

const toLines = (afd: string): string[] =>
  afd
    .split('\n')
    .map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))

// A punch or an employee record cut short would be left out by the parser, so its length is checked too
export const isAfdRecordLine = (line: string): boolean => {
  if (!RECORD_LINE.test(line)) return false
  const lengths = RECORD_LENGTHS[line[9]]
  return lengths === undefined || lengths.includes(line.length)
}

// The agent reads only the records, and a file exported from the device may also hold the header, the
// trailer and the signature after it, which carry no punch (#207)
export const findInvalidAfdLine = (afd: string): number | null => {
  const lines = toLines(afd)
  const lastRecordIndex = lines.findLastIndex((line) => isAfdRecordLine(line))
  let isAfterTrailer = false
  for (const [index, line] of lines.entries()) {
    if (line === '' || isAfdRecordLine(line)) continue
    const isFirstLine = lines
      .slice(0, index)
      .every((previous) => previous === '')
    if (isFirstLine && HEADER_LINE.test(line)) continue
    if (
      index > lastRecordIndex &&
      (isAfterTrailer || TRAILER_LINE.test(line))
    ) {
      isAfterTrailer = true
      continue
    }
    return index + 1
  }
  return null
}

// A clock that identifies by the CPF also exports the old layout, with the CPF in the field of the PIS (#340)
export const hasPisPunch = (afd: string): boolean =>
  toLines(afd).some(
    (line) =>
      line[9] === PUNCH_RECORD_TYPE && line.length === PIS_PUNCH_RECORD_LENGTH
  )

export const getAfdRecordLines = (afd: string): string[] =>
  toLines(afd).filter((line) => isAfdRecordLine(line))
