import { findRegimeLimitBreaks } from '@/models/journey-regime/utils'
import { getRestPlanningFinalDate } from '@/models/rest-rule/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectRegimeLimits: TPendingItemDetector = ({
  today,
  shiftPatterns,
  regimeVersions
}) =>
  shiftPatterns
    .flatMap((shiftPattern) =>
      findRegimeLimitBreaks({
        shiftPattern,
        regimeVersions,
        initialDate: today,
        finalDate: getRestPlanningFinalDate(today)
      }).map(
        ({ versionId, regimeVersionId, ...limitBreak }) =>
          ({
            key: `regime-limit:${limitBreak.limit}:${versionId}:${regimeVersionId}`,
            type: 'regime-limit',
            shiftPattern: { id: shiftPattern.id, name: shiftPattern.name },
            ...limitBreak
          }) satisfies TPendingItem
      )
    )
    .toSorted((a, b) => a.date.localeCompare(b.date))
