import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { journeyModel } from '@/models/journey/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { getDiscountedReasons } from '@/models/journey-regime/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const MONDAY = '2026-03-02'
const TUESDAY = '2026-03-03'
const WEDNESDAY = '2026-03-04'
const FRIDAY = '2026-03-06'

let companyId: string
let employee: User
let nightEmployee: User
let unscheduledEmployee: User

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()

  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 3), companyId)
  )
  const [first, second, third] = await userModel.findManyByCompanyId(companyId)
  employee = first
  nightEmployee = second
  unscheduledEmployee = third

  await orchestrator.createOvertimeBands(companyId)
  await orchestrator.assignShift({
    companyId,
    userId: employee.id,
    startDate: MONDAY,
    days: [['08:00', '12:00'], []]
  })
  await punchRecordModel.createManyNonExistentInAfd([
    {
      companyId,
      userId: employee.id,
      datetime: new Date(`${MONDAY}T08:00:00.000Z`)
    },
    {
      companyId,
      userId: employee.id,
      datetime: new Date(`${MONDAY}T12:00:00.000Z`)
    },
    {
      companyId,
      userId: second.id,
      datetime: new Date(`${MONDAY}T09:00:00.000Z`)
    }
  ])
})

describe('Journey Model', () => {
  describe('findUserDays', () => {
    test("Calculates each day of the period from the employee's own punches and shift", async () => {
      const { days, overtimePercentages } = await journeyModel.findUserDays({
        companyId,
        user: employee,
        initialDate: MONDAY,
        finalDate: TUESDAY
      })

      expect(overtimePercentages).toEqual([50, 100])
      expect(days.map(({ date }) => date)).toEqual([MONDAY, TUESDAY])
      expect(days[0].punchRecords).toHaveLength(2)
      expect(
        days[0].punchRecords.every(({ userId }) => userId === employee.id)
      ).toBe(true)
      expect(days[0].journey).toMatchObject({
        kind: 'workday',
        expected: 240,
        worked: 240
      })
      expect(days[1].journey.kind).toBe('day-off')
    })

    test('Follows the tolerances and the overtime bands of the company', async () => {
      await journeyRulesModel.saveRules(
        {
          companyId,
          punchTolerance: '0',
          dailyTolerance: '0',
          maxLunch: '02:00',
          maxContinuousWork: '06:00',
          minBreak: '01:00',
          minRestBetweenJourneys: '11:00',
          maxDailyOvertime: '02:00',
          maxBreakShift: '15',
          maxPaidBreak: '20',
          extraMinutesLimit: '10',
          extraMinutesMinDays: '3'
        },
        TEST_ACTOR
      )
      await punchRecordModel.createManyNonExistentInAfd(
        [
          `${TUESDAY}T08:00`,
          `${TUESDAY}T12:00`,
          `${WEDNESDAY}T08:03`,
          `${WEDNESDAY}T12:00`
        ].map((datetime) => ({
          companyId,
          userId: employee.id,
          datetime: new Date(`${datetime}:00.000Z`)
        }))
      )

      const { days } = await journeyModel.findUserDays({
        companyId,
        user: employee,
        initialDate: TUESDAY,
        finalDate: WEDNESDAY
      })

      expect(days[0].journey).toMatchObject({
        kind: 'day-off',
        overtime: [{ percentage: 100, minutes: 240 }]
      })
      expect(days[1].journey).toMatchObject({ kind: 'workday', lateness: 3 })
    })

    test('Calculates an optional holiday as a day of the schedule', async () => {
      await holidayModel.create(
        {
          companyId,
          date: FRIDAY,
          name: 'Ponto facultativo da cidade',
          scope: 'municipal',
          recurrence: 'once',
          optional: 'true'
        },
        TEST_ACTOR
      )

      const { days } = await journeyModel.findUserDays({
        companyId,
        user: employee,
        initialDate: FRIDAY,
        finalDate: FRIDAY
      })

      expect(days[0].journey).toMatchObject({
        kind: 'workday',
        holidayName: null,
        optionalHolidayName: 'Ponto facultativo da cidade',
        expected: 240,
        absence: 240
      })
    })

    test('Matches a shift past midnight to its punches of the next day, across the edges of the period', async () => {
      const day = '2026-03-10'
      await orchestrator.assignShift({
        companyId,
        userId: nightEmployee.id,
        startDate: '2026-03-09',
        days: [['22:00', '06:00']]
      })
      await punchRecordModel.createManyNonExistentInAfd(
        [
          '2026-03-09T22:00',
          '2026-03-10T06:00',
          '2026-03-10T22:00',
          '2026-03-11T06:00'
        ].map((datetime) => ({
          companyId,
          userId: nightEmployee.id,
          datetime: new Date(`${datetime}:00.000Z`)
        }))
      )

      const { days } = await journeyModel.findUserDays({
        companyId,
        user: nightEmployee,
        initialDate: day,
        finalDate: day
      })

      expect(days).toHaveLength(1)
      expect(days[0].punchRecords.map(({ datetime }) => datetime)).toEqual([
        new Date('2026-03-10T22:00:00.000Z'),
        new Date('2026-03-11T06:00:00.000Z')
      ])
      expect(days[0].journey).toMatchObject({
        kind: 'workday',
        hasOddPunches: false,
        expected: 480,
        worked: 480,
        lateness: 0,
        overtime: []
      })
    })

    test('Checks the rest between journeys of the first day against the day before the period', async () => {
      const day = '2026-03-17'
      await punchRecordModel.createManyNonExistentInAfd(
        [
          '2026-03-16T13:00',
          '2026-03-16T22:00',
          '2026-03-17T07:00',
          '2026-03-17T11:00'
        ].map((datetime) => ({
          companyId,
          userId: unscheduledEmployee.id,
          datetime: new Date(`${datetime}:00.000Z`)
        }))
      )
      const period = { initialDate: day, finalDate: day }

      const { days } = await journeyModel.findUserDays({
        companyId,
        user: unscheduledEmployee,
        ...period
      })
      const [companyDays] = await journeyModel.findCompanyDays({
        companyId,
        users: [unscheduledEmployee],
        period,
        rules: await journeyRulesModel.findByCompanyId(companyId),
        regimeVersions: []
      })

      for (const { date, journey } of [days, companyDays.days].flat()) {
        expect(date).toBe(day)
        expect(journey.alerts).toEqual(['short-rest-between-journeys'])
      }
    })

    test('Counts the paid breaks of the regime and expects them from the employees not exempt', async () => {
      const versions = await journeyRegimeModel.findManyByCompanyId(companyId)
      const oldest = versions.at(-1)!
      await journeyRegimeModel.update(
        {
          id: oldest.id,
          companyId,
          startDate: oldest.startDate,
          dailyLimit: minutesToTime(oldest.dailyLimit),
          weeklyLimit: minutesToTime(oldest.weeklyLimit),
          weeklyLimitMode: oldest.weeklyLimitMode,
          weeklyRests: String(oldest.weeklyRests),
          weeklyRestMode: oldest.weeklyRestMode,
          sundayRestInterval: String(oldest.sundayRestInterval),
          womenSundayRestInterval: String(oldest.womenSundayRestInterval),
          overtimeDestination: oldest.overtimeDestination,
          absenceTreatment: oldest.absenceTreatment,
          holidayTreatment: oldest.holidayTreatment,
          discountedReasons: getDiscountedReasons(oldest),
          paidBreaks: 'true',
          paidBreakMax: '20'
        },
        TEST_ACTOR
      )
      await punchRecordModel.createManyNonExistentInAfd(
        [
          '2026-03-10T08:00',
          '2026-03-10T10:00',
          '2026-03-10T10:15',
          '2026-03-10T12:00',
          '2026-03-12T08:00',
          '2026-03-12T12:00'
        ].map((datetime) => ({
          companyId,
          userId: employee.id,
          datetime: new Date(`${datetime}:00.000Z`)
        }))
      )
      const findDays = async (paidBreakExempt: boolean) => {
        const { days } = await journeyModel.findUserDays({
          companyId,
          user: { ...employee, paidBreakExempt },
          initialDate: '2026-03-10',
          finalDate: '2026-03-12'
        })
        return days.filter(({ date }) => date !== '2026-03-11')
      }

      const [withBreak, withoutBreak] = await findDays(false)
      expect(withBreak.journey).toMatchObject({
        paidBreaks: [{ start: 600, end: 615 }],
        worked: 240,
        lateness: 0,
        alerts: []
      })
      expect(withoutBreak.journey.alerts).toEqual(['missing-paid-break'])
      const [, exempt] = await findDays(true)
      expect(exempt.journey.alerts).toEqual([])
    })
  })
})
