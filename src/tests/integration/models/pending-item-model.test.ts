import { beforeAll, describe, expect, test } from 'vitest'

import { wallClockNow } from '@/infra/dayjs'
import { KnownError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { PendingItemNotFoundError } from '@/models/pending-item/errors'
import { pendingItemModel } from '@/models/pending-item/model'
import { isDismissible } from '@/models/pending-item/utils'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceRepository } from '@/repositories/device-repository'
import { pendingItemRepository } from '@/repositories/pending-item-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const ADMIN_NAME = 'Admin das Pendências'

let companyId: string
let otherCompanyId: string
let adminId: string
let scheduledUserId: string
let unscheduledUserId: string
let dismissedUserId: string

const getKeys = (items: { key: string }[]): string[] =>
  items.map(({ key }) => key)

const DATE_FORMAT = 'YYYY-MM-DD'

const daysAgo = (days: number): string =>
  wallClockNow().subtract(days, 'day').format(DATE_FORMAT)

let deviceId: string
let lastNsr = 0

const punch = async (
  userId: string,
  date: string,
  ...times: string[]
): Promise<void> => {
  await punchRecordModel.createManyExistentsInAfd(
    times.map((time) => {
      lastNsr += 1
      return {
        companyId,
        deviceId,
        userId,
        datetime: new Date(`${date}T${time}:00Z`),
        afdDatetime: new Date(`${date}T${time}:00Z`),
        nsr: lastNsr,
        registrationType: '3',
        hexadecimalCheckDigit: 'abcd'
      }
    })
  )
}

const findOddPunchKeys = async (): Promise<string[]> => {
  const { open } = await pendingItemModel.findManyByCompanyId({
    companyId,
    canEdit: true
  })
  return getKeys(open).filter((key) => key.startsWith('odd-punches:'))
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  ;({ id: otherCompanyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 3), companyId)
  )
  ;[
    { id: scheduledUserId },
    { id: unscheduledUserId },
    { id: dismissedUserId }
  ] = await userModel.findManyByCompanyId(companyId)
  await userModel.update(
    {
      id: dismissedUserId,
      companyId,
      status: 'dismissed',
      dismissalDate: '2026-01-15',
      dismissalReason: 'without-cause'
    },
    TEST_ACTOR
  )
  await orchestrator.assignShift({
    companyId,
    userId: scheduledUserId,
    startDate: '2026-01-01',
    days: [['07:00', '19:00']]
  })
  adminId = await orchestrator.createMember({
    companyId,
    role: 'admin',
    name: ADMIN_NAME,
    email: 'admin-das-pendencias@easy-ponto.test',
    password: 'senha-do-admin'
  })
})

describe('pendingItemModel', () => {
  test('Lists the open items of the active employees, from the current data', async () => {
    const { open, dismissed } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })
    const keys = getKeys(open)

    expect(dismissed).toEqual([])
    expect(keys).toContain('company-setup:device')
    expect(keys).toContain('company-setup:overtime-bands')
    expect(keys).not.toContain('company-setup:company')
    expect(keys).toContain(`user-without-schedule:${unscheduledUserId}`)
    expect(keys).not.toContain(`user-without-schedule:${scheduledUserId}`)
    expect(keys.filter((key) => key.includes(dismissedUserId))).toEqual([])
    const scheduleAlerts = open.flatMap((item) =>
      item.type === 'schedule-alert' && item.user.id === scheduledUserId
        ? [item.alert]
        : []
    )
    // The long journey is of the pattern, which has an item of its own
    expect(scheduleAlerts).toEqual([
      'long-continuous-work',
      'short-meal-break',
      'long-overtime'
    ])
    expect(open.filter(({ type }) => type === 'regime-limit')).toContainEqual(
      expect.objectContaining({ limit: 'daily', user: null })
    )
  })

  test('Lists the weeks below the rests of the regime and the Sundays worked past its interval', async () => {
    const findRestItems = async (): Promise<
      { type: string; intervalWeeks?: number }[]
    > => {
      const { open } = await pendingItemModel.findManyByCompanyId({
        companyId,
        canEdit: true
      })
      return open.filter(
        (item) =>
          (item.type === 'weekly-rest' || item.type === 'sunday-rest') &&
          item.user.id === scheduledUserId
      )
    }

    const items = await findRestItems()
    expect(items).toContainEqual(
      expect.objectContaining({ type: 'weekly-rest', kind: 'week', rests: 0 })
    )
    expect(items).toContainEqual(
      expect.objectContaining({ type: 'sunday-rest', intervalWeeks: 4 })
    )

    await userModel.update(
      {
        id: scheduledUserId,
        companyId,
        status: 'registered',
        sex: 'female'
      },
      TEST_ACTOR
    )
    expect(await findRestItems()).toContainEqual(
      expect.objectContaining({ type: 'sunday-rest', intervalWeeks: 2 })
    )
  })

  test('Leaves a fixed case out of the list', async () => {
    await orchestrator.createOvertimeBands(companyId)

    const { open } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })

    expect(getKeys(open)).not.toContain('company-setup:overtime-bands')
  })

  test('Leaves the company setup out for who only views', async () => {
    const { open } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: false
    })
    const keys = getKeys(open)

    expect(keys).not.toContain('company-setup:device')
    expect(keys).toContain(`user-without-schedule:${unscheduledUserId}`)
  })

  test('Moves a dismissed item to the dismissed list, with who dismissed it', async () => {
    const key = `user-without-schedule:${unscheduledUserId}`
    const { open: openBefore } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })

    await pendingItemModel.dismiss({ companyId, key, dismissedById: adminId })
    const { open, dismissed } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })

    expect(getKeys(open)).not.toContain(key)
    expect(dismissed).toEqual([
      expect.objectContaining({
        key,
        type: 'user-without-schedule',
        dismissedByName: ADMIN_NAME,
        dismissedAt: expect.any(Date)
      })
    ])
    expect(open).toHaveLength(openBefore.length - 1)
  })

  test('Keeps the dismissals of a company apart from the others', async () => {
    await expect(
      pendingItemModel.dismiss({
        companyId: otherCompanyId,
        key: `user-without-schedule:${unscheduledUserId}`,
        dismissedById: adminId
      })
    ).rejects.toBeInstanceOf(PendingItemNotFoundError)

    const { dismissed } = await pendingItemModel.findManyByCompanyId({
      companyId: otherCompanyId,
      canEdit: true
    })
    expect(dismissed).toEqual([])
  })

  test('Brings a restored item back to the open list', async () => {
    const key = `user-without-schedule:${unscheduledUserId}`

    await pendingItemModel.restore({ companyId, key })
    const { open, dismissed } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })

    expect(getKeys(open)).toContain(key)
    expect(dismissed).toEqual([])
    await expect(
      pendingItemModel.restore({ companyId, key })
    ).rejects.toBeInstanceOf(PendingItemNotFoundError)
  })

  test('Restores a schedule alert dismissed when it was worse', async () => {
    const findAlert = async (): Promise<{
      openKey?: string
      dismissedKey?: string
    }> => {
      const { open, dismissed } = await pendingItemModel.findManyByCompanyId({
        companyId,
        canEdit: true
      })
      const prefix = 'schedule-alert:long-overtime:'
      return {
        openKey: getKeys(open).find((key) => key.startsWith(prefix)),
        dismissedKey: getKeys(dismissed).find((key) => key.startsWith(prefix))
      }
    }
    const { openKey: key } = await findAlert()
    await pendingItemRepository.dismiss({
      companyId,
      key: key!.replace(/\d+$/, '900'),
      dismissedById: adminId
    })
    expect(await findAlert()).toEqual({ dismissedKey: key })

    await pendingItemModel.restore({ companyId, key: key! })
    expect(await findAlert()).toEqual({ openKey: key })
  })

  test('Refuses to dismiss a case that no longer exists', async () => {
    await expect(
      pendingItemModel.dismiss({
        companyId,
        key: `user-without-schedule:${scheduledUserId}`,
        dismissedById: adminId
      })
    ).rejects.toBeInstanceOf(PendingItemNotFoundError)
  })

  test('Refuses to dismiss a key of an unknown type', async () => {
    await expect(
      pendingItemModel.dismiss({
        companyId,
        key: `unknown:${scheduledUserId}`,
        dismissedById: adminId
      })
    ).rejects.toBeInstanceOf(PendingItemNotFoundError)
  })

  test('Dismisses an item of each type of the list, which loads only the data of that type', async () => {
    const { open } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })
    const keys = Map.groupBy(
      open.filter((item) => isDismissible(item)),
      ({ type }) => type
    )
      .values()
      .map(([{ key }]) => key)
      .toArray()
    expect(keys.length).toBeGreaterThan(1)

    for (const key of keys) {
      await pendingItemModel.dismiss({ companyId, key, dismissedById: adminId })
    }
    const { dismissed } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })
    expect(getKeys(dismissed)).toEqual(keys)

    for (const key of keys) await pendingItemModel.restore({ companyId, key })
  })

  test('Never dismisses the company setup', async () => {
    const dismissal = pendingItemModel.dismiss({
      companyId,
      key: 'company-setup:device',
      dismissedById: adminId
    })

    await expect(dismissal).rejects.toBeInstanceOf(Error)
    await expect(dismissal).rejects.not.toBeInstanceOf(KnownError)
    const { open } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })
    expect(getKeys(open)).toContain('company-setup:device')
  })

  test('Leaves the employees outside the journey control out of the pending items', async () => {
    const { pis } = deviceUsers[3]
    await userModel.createMany(mapDeviceUserToUser([deviceUsers[3]], companyId))
    const users = await userModel.findManyByCompanyId(companyId)
    const untrackedUserId = users.find((user) => user.pis === pis)!.id
    await orchestrator.assignShift({
      companyId,
      userId: untrackedUserId,
      startDate: '2026-01-01',
      days: [['07:00', '19:00']]
    })
    const findUserKeys = async (): Promise<string[]> => {
      const { open } = await pendingItemModel.findManyByCompanyId({
        companyId,
        canEdit: true
      })
      return getKeys(open).filter((key) => key.includes(untrackedUserId))
    }
    expect(await findUserKeys()).not.toEqual([])

    await userModel.update(
      {
        id: untrackedUserId,
        companyId,
        status: 'registered',
        contractType: 'untracked',
        untrackedReason: 'management'
      },
      TEST_ACTOR
    )

    expect(await findUserKeys()).toEqual([])
  })

  describe('odd punches', () => {
    const today = daysAgo(0)
    const yesterday = daysAgo(1)

    beforeAll(async () => {
      ;({ id: deviceId } = await orchestrator.createDevice({ companyId }))
      await punch(scheduledUserId, yesterday, '07:00', '12:00', '13:00')
      await punch(scheduledUserId, today, '07:00')
      await punch(scheduledUserId, daysAgo(40), '07:00')
      await punch(dismissedUserId, yesterday, '07:00')
    })

    test('Lists the days until yesterday with odd punches of the active employees', async () => {
      expect(await findOddPunchKeys()).toEqual([
        `odd-punches:${scheduledUserId}:${yesterday}`
      ])
    })

    test('Reaches back to the start of the open hours bank period', async () => {
      await hoursBankModel.start({ companyId, date: daysAgo(45) }, TEST_ACTOR)

      expect(await findOddPunchKeys()).toEqual([
        `odd-punches:${scheduledUserId}:${daysAgo(40)}`,
        `odd-punches:${scheduledUserId}:${yesterday}`
      ])

      const { lastClosing } = await hoursBankModel.generate({ companyId })
      await hoursBankModel.reopen(
        { id: lastClosing!.id, companyId },
        TEST_ACTOR
      )
    })

    test('Leaves the day out once a punch is disregarded and the day is even', async () => {
      const [record] = await punchRecordModel.findMany({
        companyId,
        userId: scheduledUserId,
        initialDate: yesterday,
        finalDate: yesterday
      })
      const reasons = await punchReasonModel.findManyByCompanyId(companyId)
      await punchRecordModel.disregard({
        id: record.id,
        companyId,
        reasonId: reasons.find(({ disregard }) => disregard)!.id,
        actorId: adminId,
        actorName: ADMIN_NAME
      })

      expect(await findOddPunchKeys()).toEqual([])
    })
  })

  test('Lists a dismissed employee an active device still has', async () => {
    const device = await orchestrator.createDevice({ companyId })
    await deviceRepository.addUser({
      deviceId: device.id,
      userId: dismissedUserId
    })

    const { open } = await pendingItemModel.findManyByCompanyId({
      companyId,
      canEdit: true
    })

    expect(getKeys(open)).toContain(`dismissed-on-device:${dismissedUserId}`)
  })
})
