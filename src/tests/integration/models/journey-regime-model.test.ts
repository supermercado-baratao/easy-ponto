import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import { companyModel } from '@/models/company/model'
import {
  JourneyRegimeVersionNotFoundError,
  LastJourneyRegimeVersionError
} from '@/models/journey-regime/errors'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { DEFAULT_JOURNEY_REGIME_VERSIONS } from '@/models/journey-regime/utils'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
})

const createCompany = async (): Promise<string> => {
  const { id } = await companyModel.create(orchestrator.createCompanyData())
  return id
}

const VERSION_DATA = {
  startDate: '2026-11-01',
  dailyLimit: '08:24',
  weeklyLimit: '42:00',
  weeklyLimitMode: 'week',
  weeklyRests: '2',
  weeklyRestMode: 'week',
  sundayRestInterval: '3',
  womenSundayRestInterval: '2',
  overtimeDestination: 'bank',
  bankBasis: 'collective',
  bankDeadlineMode: 'months',
  bankDeadlineMonths: '12',
  absenceTreatment: 'bank',
  holidayTreatment: 'overtime'
}

describe('Journey Regime Model', () => {
  test('Starts a new company with the versions of the law, the latest first', async () => {
    const companyId = await createCompany()

    expect(await journeyRegimeModel.findManyByCompanyId(companyId)).toEqual(
      DEFAULT_JOURNEY_REGIME_VERSIONS.toReversed().map((version) =>
        expect.objectContaining({ ...version, companyId })
      )
    )
  })

  test('Resolves the version in effect on a date, the oldest one before every start', async () => {
    const companyId = await createCompany()

    const weeklyLimitOn = async (date: string): Promise<number> => {
      const { weeklyLimit } = await journeyRegimeModel.findInEffect({
        companyId,
        date
      })
      return weeklyLimit
    }

    expect(await weeklyLimitOn('1970-01-01')).toBe(44 * 60)
    expect(await weeklyLimitOn('2026-12-15')).toBe(44 * 60)
    expect(await weeklyLimitOn('2026-12-16')).toBe(42 * 60)
    expect(await weeklyLimitOn('2027-12-16')).toBe(40 * 60)
  })

  test('Creates a version of the given company only', async () => {
    const [companyId, otherId] = await Promise.all([
      createCompany(),
      createCompany()
    ])

    const created = await journeyRegimeModel.create(
      {
        companyId,
        ...VERSION_DATA
      },
      TEST_ACTOR
    )

    expect(created).toMatchObject({
      companyId,
      startDate: '2026-11-01',
      dailyLimit: 504,
      weeklyLimit: 2520,
      weeklyRests: 2
    })
    expect(
      await journeyRegimeModel.findInEffect({ companyId, date: '2026-11-20' })
    ).toEqual(created)
    expect(await journeyRegimeModel.findManyByCompanyId(otherId)).toHaveLength(
      DEFAULT_JOURNEY_REGIME_VERSIONS.length
    )
  })

  test('Refuses two versions with the same start date', async () => {
    const companyId = await createCompany()

    await expect(
      journeyRegimeModel.create(
        {
          companyId,
          ...VERSION_DATA,
          startDate: '2026-12-16'
        },
        TEST_ACTOR
      )
    ).rejects.toThrow(ZodError)
  })

  test('Updates every field of a version, keeping its date unique', async () => {
    const companyId = await createCompany()
    const [, middle] = await journeyRegimeModel.findManyByCompanyId(companyId)

    const updated = await journeyRegimeModel.update(
      {
        id: middle.id,
        companyId,
        ...VERSION_DATA,
        weeklyLimitMode: 'month-average',
        weeklyRestMode: 'month-average',
        overtimeDestination: 'mixed',
        policyPercentages: ['50', '100'],
        policyRatios: ['1,5', '1'],
        paidPercentages: ['100'],
        bankBasis: 'written-individual',
        bankDeadlineMode: 'months',
        bankDeadlineMonths: '6',
        absenceTreatment: 'rest',
        absenceFallback: 'salary',
        holidayTreatment: 'rest',
        holidayRestMode: 'fixed',
        holidayRestMinutes: '07:20',
        holidayLimit: '05:00',
        discountedReasons: ['resignation', 'with-cause'],
        nightWork: 'true',
        nightStart: '21:00',
        nightEnd: '05:00',
        nightReducedHour: 'false',
        nightPercentage: '25',
        nightExtension: 'true',
        partTimeOvertimeDestination: 'next-week'
      },
      TEST_ACTOR
    )

    expect(updated).toMatchObject({
      id: middle.id,
      startDate: '2026-11-01',
      dailyLimit: 504,
      weeklyLimitMode: 'month-average',
      weeklyRestMode: 'month-average',
      overtimeDestination: 'mixed',
      overtimePolicies: [
        { percentage: 50, paid: false, ratio: 1.5 },
        { percentage: 100, paid: true, ratio: 1 }
      ],
      bankBasis: 'written-individual',
      bankDeadlineMode: 'months',
      bankDeadlineMonths: 6,
      absenceTreatment: 'rest',
      absenceFallback: 'salary',
      holidayTreatment: 'rest',
      holidayRestMode: 'fixed',
      holidayRestMinutes: 440,
      holidayLimit: 300,
      terminationNegativeBalances: {
        'without-cause': 'waive',
        resignation: 'discount',
        'with-cause': 'discount',
        'mutual-agreement': 'waive',
        'fixed-term-end': 'waive'
      },
      nightWork: true,
      nightStart: 1260,
      nightEnd: 300,
      nightReducedHour: false,
      nightPercentage: 25,
      nightExtension: true,
      partTimeOvertimeDestination: 'next-week'
    })
    await expect(
      journeyRegimeModel.update(
        {
          id: middle.id,
          companyId,
          ...VERSION_DATA,
          startDate: '2027-12-16'
        },
        TEST_ACTOR
      )
    ).rejects.toThrow(ZodError)
  })

  test('Refuses to change a version of another company', async () => {
    const [companyId, otherId] = await Promise.all([
      createCompany(),
      createCompany()
    ])
    const [version] = await journeyRegimeModel.findManyByCompanyId(companyId)

    await expect(
      journeyRegimeModel.update(
        {
          id: version.id,
          companyId: otherId,
          ...VERSION_DATA
        },
        TEST_ACTOR
      )
    ).rejects.toThrow(JourneyRegimeVersionNotFoundError)
    await expect(
      journeyRegimeModel.remove(
        { id: version.id, companyId: otherId },
        TEST_ACTOR
      )
    ).rejects.toThrow(JourneyRegimeVersionNotFoundError)
  })

  test('Removes a version but keeps the last one', async () => {
    const companyId = await createCompany()
    const [latest, middle, oldest] =
      await journeyRegimeModel.findManyByCompanyId(companyId)

    await journeyRegimeModel.remove({ id: latest.id, companyId }, TEST_ACTOR)
    await journeyRegimeModel.remove({ id: middle.id, companyId }, TEST_ACTOR)

    await expect(
      journeyRegimeModel.remove({ id: oldest.id, companyId }, TEST_ACTOR)
    ).rejects.toThrow(LastJourneyRegimeVersionError)
    expect(await journeyRegimeModel.findManyByCompanyId(companyId)).toEqual([
      oldest
    ])
  })
})
