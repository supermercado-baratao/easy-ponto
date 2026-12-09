import { wallClockNow } from '@/infra/dayjs'
import { journeyModel } from '@/models/journey/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { isUntracked } from '@/models/user/utils'
import { userRepository } from '@/repositories/user-repository'

import { findParamsSchema } from './schema'
import type { TBreakMap, TBreakMapFindParams } from './types'
import {
  buildBreakMapRow,
  getBreakSlots,
  isShownInBreakMap,
  sortBreakMapRows
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const find = async (params: TBreakMapFindParams): Promise<TBreakMap> => {
  const { companyId, date, userIds } = findParamsSchema.parse(params)
  const [savedUsers, rules, regimeVersions] = await Promise.all([
    userRepository.findManyByCompanyId(companyId),
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const users = savedUsers.filter(({ id }) => userIds.includes(id))
  const [companyDays, companyShiftDays] = await Promise.all([
    journeyModel.findCompanyDays({
      companyId,
      users,
      period: { initialDate: date, finalDate: date },
      rules,
      regimeVersions
    }),
    shiftAssignmentModel.findCompanyDays({
      companyId,
      initialDate: date,
      finalDate: date
    })
  ])
  const now = wallClockNow()
  const nowMinutes =
    now.format(DATE_FORMAT) === date ? now.hour() * 60 + now.minute() : null
  const rows = sortBreakMapRows(
    users
      .map((user) => {
        const journeyDay = companyDays
          .find(({ userId }) => userId === user.id)
          ?.days.find((day) => day.date === date)
        const shiftDay = companyShiftDays
          .find(({ userId }) => userId === user.id)
          ?.days.find((day) => day.date === date)
        return buildBreakMapRow({
          user,
          // The schedule of an employee outside the journey control is only planning (CLT art. 62)
          shiftDay: isUntracked(user) ? null : (shiftDay ?? null),
          journey: journeyDay?.journey ?? {
            pairs: [],
            preAssignedBreaks: [],
            nursingBreaks: [],
            paidBreaks: [],
            exception: null,
            alerts: []
          },
          now: nowMinutes
        })
      })
      .filter((row) => isShownInBreakMap(row))
  )
  return { rows, slots: getBreakSlots(rows) }
}

export const breakMapModel = { find }
