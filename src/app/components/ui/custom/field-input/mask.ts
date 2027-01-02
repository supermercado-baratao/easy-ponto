import { dayjs } from '@/infra/dayjs'

export type TMaskKind = 'date' | 'month' | 'time'

type TMask = {
  placeholder: string
  separator: string
  // The digits of each part, in the order they are typed
  parts: number[]
  // The highest first digit of each part: a higher one is the whole part (e.g. 7 is the hour 07)
  maxFirstDigits: number[]
  isoPattern: RegExp
  // The value the form sends, which is the one of the native inputs, or null while incomplete or impossible
  toValue: (parts: string[]) => string | null
  toParts: (value: string) => string[]
}

const isDate = (value: string): boolean =>
  dayjs(value).format('YYYY-MM-DD') === value

export const MASKS: Record<TMaskKind, TMask> = {
  date: {
    placeholder: 'dd/mm/aaaa',
    separator: '/',
    parts: [2, 2, 4],
    maxFirstDigits: [3, 1, 9],
    isoPattern: /^\d{4}-\d{2}-\d{2}$/,
    toValue: ([day, month, year]) => {
      const value = `${year}-${month}-${day}`
      return isDate(value) ? value : null
    },
    toParts: (value) => value.split('-').toReversed()
  },
  month: {
    placeholder: 'mm/aaaa',
    separator: '/',
    parts: [2, 4],
    maxFirstDigits: [1, 9],
    isoPattern: /^\d{4}-\d{2}$/,
    toValue: ([month, year]) =>
      isDate(`${year}-${month}-01`) ? `${year}-${month}` : null,
    toParts: (value) => value.split('-').toReversed()
  },
  time: {
    placeholder: 'hh:mm',
    separator: ':',
    parts: [2, 2],
    maxFirstDigits: [2, 5],
    isoPattern: /^\d{2}:\d{2}$/,
    toValue: ([hour, minute]) =>
      Number(hour) < 24 && Number(minute) < 60 ? `${hour}:${minute}` : null,
    toParts: (value) => value.split(':')
  }
}

// Writes the separators while the person types, so the numeric keyboard of a phone is enough. Only a part that
// can't take another digit is closed
export const applyMask = (kind: TMaskKind, text: string): string => {
  const { separator, parts, maxFirstDigits } = MASKS[kind]
  const filled: string[] = ['']
  for (const character of text) {
    const index = filled.length - 1
    const isLast = index === parts.length - 1
    if (!/\d/.test(character)) {
      if (!isLast && filled[index] !== '') {
        filled[index] = filled[index].padStart(parts[index], '0')
        filled.push('')
      }
      continue
    }
    if (filled[index].length === parts[index]) continue
    const isWholePart =
      filled[index] === '' &&
      parts[index] === 2 &&
      Number(character) > maxFirstDigits[index]
    filled[index] += isWholePart ? `0${character}` : character
    if (!isLast && filled[index].length === parts[index]) filled.push('')
  }
  return filled.join(separator)
}

// The text of a value, and the text itself when it isn't one: an invalid value the action returned stays as typed
export const toText = (kind: TMaskKind, value: string): string => {
  const { isoPattern, separator, toParts } = MASKS[kind]
  return isoPattern.test(value) ? toParts(value).join(separator) : value
}

export const toValue = (kind: TMaskKind, text: string): string | null => {
  const { separator, parts, toValue } = MASKS[kind]
  const typed = text.split(separator)
  const isComplete =
    typed.length === parts.length &&
    typed.every(
      (part, index) => /^\d+$/.test(part) && part.length === parts[index]
    )
  return isComplete ? toValue(typed) : null
}

// A value pasted or filled in the format of the native inputs is shown in the one of the app
export const readText = (
  kind: TMaskKind,
  text: string,
  previous: string,
  isAtEnd: boolean
): string => {
  if (MASKS[kind].isoPattern.test(text)) return toText(kind, text)
  // Erasing or editing in the middle keeps the text as it is, or the separator just erased would come back
  if (!isAtEnd || text.length <= previous.length) {
    return text.replaceAll(/[^\d/:]/g, '')
  }
  return applyMask(kind, text)
}

// On leaving the field: a single-digit day, month or hour is completed, and a year of two digits is of this century.
// A single minute stays incomplete, since 12:5 may be 12:05 or 12:50
export const completeText = (kind: TMaskKind, text: string): string => {
  const { separator, parts } = MASKS[kind]
  const typed = applyMask(kind, text).split(separator)
  if (typed.length !== parts.length || typed.includes('')) return text
  const completed = typed.map((part, index) => {
    if (kind === 'time' && index === parts.length - 1) return part
    if (parts[index] === 4) return part.length === 2 ? `20${part}` : part
    return part.padStart(2, '0')
  })
  const result = completed.join(separator)
  return toValue(kind, result) === null ? text : result
}
