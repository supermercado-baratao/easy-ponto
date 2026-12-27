import {
  findAssignmentRegimeLimitBreaks,
  findRegimeLimitBreaks
} from '@/models/journey-regime/utils'
import { getRestPlanningFinalDate } from '@/models/rest-rule/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectRegimeLimits: TPendingItemDetector<
  'today' | 'users' | 'shiftPatterns' | 'restDays' | 'regimeVersions'
> = ({ today, users, shiftPatterns, restDays, regimeVersions }) => {
  const period = {
    regimeVersions,
    initialDate: today,
    finalDate: getRestPlanningFinalDate(today)
  }
  const dailyItems = shiftPatterns.flatMap((shiftPattern) =>
    findRegimeLimitBreaks({ shiftPattern, ...period }).map(
      ({ versionId, regimeVersionId, ...limitBreak }) =>
        ({
          key: `regime-limit:${limitBreak.limit}:${versionId}:${regimeVersionId}`,
          type: 'regime-limit',
          shiftPattern: { id: shiftPattern.id, name: shiftPattern.name },
          user: null,
          ...limitBreak
        }) satisfies TPendingItem
    )
  )
  const patternsById = new Map(
    shiftPatterns.map((shiftPattern) => [shiftPattern.id, shiftPattern])
  )
  const usersById = new Map(users.map((user) => [user.id, user]))
  const weeklyItems = restDays.flatMap(({ userId, assignments }) => {
    const user = usersById.get(userId)
    if (!user) return []
    return assignments.flatMap((assignment) => {
      const shiftPattern = patternsById.get(assignment.shiftPatternId)
      if (!shiftPattern) return []
      return findAssignmentRegimeLimitBreaks({
        assignment: { ...assignment, shiftPattern },
        ...period
      }).map(
        ({ versionId, regimeVersionId, ...limitBreak }) =>
          ({
            key: `regime-limit:${limitBreak.limit}:${assignment.id}:${versionId}:${regimeVersionId}`,
            type: 'regime-limit',
            shiftPattern: { id: shiftPattern.id, name: shiftPattern.name },
            user,
            ...limitBreak
          }) satisfies TPendingItem
      )
    })
  })
  return [...dailyItems, ...weeklyItems].toSorted((a, b) =>
    a.date.localeCompare(b.date)
  )
}
