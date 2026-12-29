import type { TPunchCheck } from '@/models/synchronization/types'

import type { TPunchChoices } from './types'

export const KEEP_REASON = 'keep'

export type TPunchPicks = {
  gapReasons: Record<string, string>
  // The punches taken out of the choice of their gap, which keep the original reason
  keptPunches: string[]
  leftOut: string[]
}

export const EMPTY_PICKS: TPunchPicks = {
  gapReasons: {},
  keptPunches: [],
  leftOut: []
}

export const NO_CHOICES: TPunchChoices = { punchReasons: {}, leftOut: [] }

const listLeaveOutIds = ({
  nearby,
  oddDays,
  justifiedDays,
  corrections
}: TPunchCheck): Set<string> =>
  new Set([
    ...nearby.map(({ id }) => id),
    ...oddDays.flatMap(({ punches }) => punches.flatMap(({ id }) => id ?? [])),
    ...justifiedDays.map(({ id }) => id),
    ...corrections.map(({ id }) => id)
  ])

// Only the choices of what the check lists: a synchronization may solve an item, and the choice made for it would
// go on without a control to undo it
export const toPunchChoices = (
  check: TPunchCheck | null,
  { gapReasons, keptPunches, leftOut }: TPunchPicks
): TPunchChoices => {
  if (!check) return NO_CHOICES
  const listed = listLeaveOutIds(check)
  return {
    punchReasons: Object.fromEntries(
      check.gaps.flatMap((gap) => {
        const reasonId = gapReasons[gap.id] ?? KEEP_REASON
        return reasonId === KEEP_REASON
          ? []
          : gap.punches
              .filter(
                ({ id, canChange }) => canChange && !keptPunches.includes(id)
              )
              .map(({ id }) => [id, reasonId])
      })
    ),
    leftOut: leftOut.filter((id) => listed.has(id))
  }
}

export const isSameChoices = (a: TPunchChoices, b: TPunchChoices): boolean =>
  JSON.stringify(a) === JSON.stringify(b)

export const listCheckItems = (check: TPunchCheck | null): string[] =>
  check
    ? [
        ...check.gaps.map(({ id }) => `gap|${id}`),
        ...check.nearby.map(({ id }) => `nearby|${id}`),
        ...check.oddDays.map(({ userId, date }) => `odd|${userId}|${date}`),
        ...check.justifiedDays.map(({ id }) => `justified|${id}`),
        ...check.corrections.map(({ id }) => `correction|${id}`),
        ...check.missing.map(({ id }) => `missing|${id}`)
      ]
    : []
