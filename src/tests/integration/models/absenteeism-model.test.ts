import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { absenteeismModel } from '@/models/absenteeism/model'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { userGroupModel } from '@/models/user-group/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

// Monday to Friday, with the week's rests on the weekend
const WEEK = { initialDate: '2026-11-02', finalDate: '2026-11-06' }

let companyId: string
let late: User
let onLeave: User
let untracked: User
let storeId: string
let cashierId: string
let medicalTypeId: string
let vacationTypeId: string

const punch = async (userId: string, date: string, ...times: string[]) => {
  for (const time of times) {
    await punchRecordModel.createNonExistentInAfd({
      companyId,
      userId,
      datetime: new Date(`${date}T${time}:00.000Z`)
    })
  }
}

const updateGroups = async (user: User, groupIds: string[]) => {
  await userModel.update(
    {
      id: user.id,
      companyId,
      status: 'registered',
      groupIds
    },
    TEST_ACTOR
  )
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await orchestrator.removeHolidays(companyId)
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 3), companyId)
  )
  ;[late, onLeave, untracked] = await userModel.findManyByCompanyId(companyId)
  await userModel.update(
    {
      id: untracked.id,
      companyId,
      status: 'registered',
      contractType: 'untracked',
      untrackedReason: 'management'
    },
    TEST_ACTOR
  )
  ;({ id: storeId } = await userGroupModel.create({ companyId, name: 'Loja' }))
  ;({ id: cashierId } = await userGroupModel.create({
    companyId,
    name: 'Caixa',
    parentId: storeId
  }))
  await updateGroups(late, [cashierId])
  await updateGroups(onLeave, [storeId])
  for (const user of [late, onLeave, untracked]) {
    await orchestrator.assignShift({
      companyId,
      userId: user.id,
      startDate: WEEK.initialDate,
      days: [
        ...Array.from({ length: 5 }, () => [
          '07:00',
          '11:00',
          '13:00',
          '17:00'
        ]),
        [],
        []
      ]
    })
  }
  const types = await justificationTypeModel.findManyByCompanyId(companyId)
  medicalTypeId = types.find(({ name }) => name === 'Atestado médico')!.id
  vacationTypeId = types.find(({ name }) => name === 'Férias')!.id
  await justificationModel.create(
    {
      companyId,
      userId: onLeave.id,
      typeId: medicalTypeId,
      startDate: '2026-11-02',
      endDate: '2026-11-03'
    },
    TEST_ACTOR
  )
  await justificationModel.create(
    {
      companyId,
      userId: onLeave.id,
      typeId: vacationTypeId,
      startDate: '2026-11-04',
      endDate: '2026-11-04',
      startTime: '07:00',
      endTime: '11:00'
    },
    TEST_ACTOR
  )
  await holidayModel.create(
    {
      companyId,
      date: '2026-11-05',
      name: 'Feriado municipal',
      scope: 'municipal',
      recurrence: 'once'
    },
    TEST_ACTOR
  )

  for (const date of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-06']) {
    await punch(late.id, date, '07:30', '11:00', '13:00', '17:00')
  }
  await punch(late.id, '2026-11-05', '07:00', '11:00')
  await punch(onLeave.id, '2026-11-04', '13:00', '17:00')
  await punch(onLeave.id, '2026-11-06', '07:00', '11:00', '13:00', '17:00')
  await punch(untracked.id, '2026-11-05', '07:00', '11:00')
})

describe('absenteeismModel', () => {
  test('Sums the hours of absence of each employee, of each month and of each group', async () => {
    const report = await absenteeismModel.generate({ companyId, ...WEEK })

    expect(report.rows).toEqual(
      [
        {
          userId: late.id,
          name: late.name,
          pis: late.pis,
          expected: 1920,
          absence: 0,
          lateness: 120,
          earlyLeave: 0,
          justified: 0
        },
        {
          userId: onLeave.id,
          name: onLeave.name,
          pis: onLeave.pis,
          expected: 1920,
          absence: 0,
          lateness: 0,
          earlyLeave: 0,
          justified: 960
        }
      ].toSorted((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    )
    expect(report.months).toEqual([
      {
        month: '2026-11',
        expected: 3840,
        absence: 0,
        lateness: 120,
        earlyLeave: 0,
        justified: 960
      }
    ])
    expect(report.groups).toEqual([
      expect.objectContaining({
        groupId: storeId,
        label: 'Loja',
        users: 2,
        expected: 3840
      }),
      expect.objectContaining({
        groupId: cashierId,
        label: 'Loja › Caixa',
        users: 1,
        lateness: 120
      })
    ])
  })

  test('Counts the whole days and the hours of each justification type', async () => {
    const report = await absenteeismModel.generate({ companyId, ...WEEK })

    expect(report.justificationTypes).toEqual([
      { id: medicalTypeId, name: 'Atestado médico', countsAsAbsence: true },
      { id: vacationTypeId, name: 'Férias', countsAsAbsence: false }
    ])
    expect(report.justificationRows).toEqual([
      {
        userId: onLeave.id,
        name: onLeave.name,
        pis: onLeave.pis,
        types: [
          { typeId: medicalTypeId, days: 2, minutes: 960 },
          { typeId: vacationTypeId, days: 0, minutes: 240 }
        ]
      }
    ])
  })

  test('Lists who punched on each holiday, leaving out the employees outside the journey control', async () => {
    const { holidays } = await absenteeismModel.generate({ companyId, ...WEEK })

    expect(holidays).toEqual([
      {
        date: '2026-11-05',
        name: 'Feriado municipal',
        users: [
          {
            userId: late.id,
            name: late.name,
            pis: late.pis,
            minutes: 240,
            compensated: false
          }
        ]
      }
    ])
  })

  test('Counts a type as an absence once it is marked', async () => {
    await justificationTypeModel.update({
      id: vacationTypeId,
      companyId,
      name: 'Férias',
      effect: 'excuse',
      countsAsAbsence: 'true'
    })

    const { rows } = await absenteeismModel.generate({
      companyId,
      ...WEEK,
      filters: { name: onLeave.name }
    })
    expect(rows).toMatchObject([{ userId: onLeave.id, justified: 1200 }])
  })
})
