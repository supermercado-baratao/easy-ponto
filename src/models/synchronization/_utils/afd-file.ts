// The browser checks the file too, so these live here instead of in `afd.ts`, which the client doesn't need
export const PUNCH_RECORD_LENGTH = 38

export const EMPLOYEE_RECORD_TYPE = '5'

export const EMPLOYEE_RECORD_LENGTH = 106

const PUNCH_RECORD_TYPE = '3'

const RECORD_LINE = /^(?!000000000)\d{9}[2-7]/

const HEADER_LINE = /^0{9}1/

const TRAILER_LINE = /^9{9}/

const RECORD_LENGTHS: Record<string, number> = {
  [PUNCH_RECORD_TYPE]: PUNCH_RECORD_LENGTH,
  [EMPLOYEE_RECORD_TYPE]: EMPLOYEE_RECORD_LENGTH
}

const toLines = (afd: string): string[] =>
  afd
    .split('\n')
    .map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))

// A punch or an employee record cut short would be left out by the parser, so its length is checked too
export const isAfdRecordLine = (line: string): boolean => {
  if (!RECORD_LINE.test(line)) return false
  const length = RECORD_LENGTHS[line[9]]
  return length === undefined || line.length === length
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

export const getAfdRecordLines = (afd: string): string[] =>
  toLines(afd).filter((line) => isAfdRecordLine(line))
