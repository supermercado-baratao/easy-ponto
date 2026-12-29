import { dayjs } from '@/infra/dayjs'

import type { TPendingItemDetector } from '../types'

// Two devices recorded the same punch. Both are true records, so nothing is disregarded on its own: the editor
// says which one stays out of the calculation (#346)
export const detectRepeatedPunches: TPendingItemDetector<
  'allUsers' | 'repeatedPunches'
> = ({ allUsers, repeatedPunches }) => {
  const users = new Map(allUsers.map(({ id, name }) => [id, { id, name }]))
  return repeatedPunches.flatMap(({ userId, datetime, deviceNames }) => {
    const user = users.get(userId)
    if (!user) return []
    const moment = dayjs(datetime)
    return {
      key: `repeated-punch:${userId}:${moment.format('YYYY-MM-DDTHH-mm')}`,
      type: 'repeated-punch' as const,
      user,
      date: moment.format('YYYY-MM-DD'),
      time: moment.hour() * 60 + moment.minute(),
      deviceNames
    }
  })
}
