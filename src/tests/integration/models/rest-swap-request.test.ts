import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { ZodError } from 'zod'

import type { User } from '@/infra/database/types'
import { auditEventModel } from '@/models/audit-event/model'
import { companyModel } from '@/models/company/model'
import {
  EmployeeRequestClosedError,
  EmployeeRequestRestSwapError
} from '@/models/employee-request/errors'
import { employeeRequestModel } from '@/models/employee-request/model'
import { holidayModel } from '@/models/holiday/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { restRuleModel } from '@/models/rest-rule/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

// Monday
const TODAY = '2026-11-16'

let companyId: string
let user: User
let actor: { id: string; name: string }

const requestSwap = async (
  restDate: string,
  newRestDate: string,
  note: string | undefined = 'Casamento da minha irmã'
) =>
  await employeeRequestModel.requestRestSwap({
    companyId,
    userId: user.id,
    restDate,
    newRestDate,
    note
  })

const getFieldErrors = async (
  promise: Promise<unknown>
): Promise<{ path: string; message: string }[]> => {
  let error: unknown
  try {
    await promise
  } catch (error_) {
    error = error_
  }
  expect(error).toBeInstanceOf(ZodError)
  return (error as ZodError).issues.map(({ path, message }) => ({
    path: path.join('.'),
    message
  }))
}

const findAdjustments = async () => {
  const adjustments = await shiftAssignmentModel.findAdjustmentsByUserId({
    userId: user.id,
    companyId
  })
  return adjustments.map(
    ({ date, kind, origin, linkedDate, employeeRequestId }) => ({
      date,
      kind,
      origin,
      linkedDate,
      employeeRequestId
    })
  )
}

const findDay = async (date: string) => {
  const [day] = await shiftAssignmentModel.findUserDays({
    companyId,
    userId: user.id,
    initialDate: date,
    finalDate: date
  })
  return day
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T12:00:00-03:00`))
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await orchestrator.removeHolidays(companyId)
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 1), companyId)
  )
  ;[user] = await userModel.findManyByCompanyId(companyId)
  const { actorId, actorName } = await orchestrator.createActor(companyId)
  actor = { id: actorId, name: actorName }
  // A 5x2 from Monday, November 2: every Saturday and Sunday off
  const workday = ['08:00', '12:00', '13:00', '17:00']
  await orchestrator.assignShift({
    companyId,
    userId: user.id,
    startDate: '2026-11-02',
    days: [workday, workday, workday, workday, workday, [], []]
  })
  await holidayModel.create(
    {
      companyId,
      date: '2026-11-20',
      name: 'Feriado municipal',
      scope: 'municipal',
      recurrence: 'once'
    },
    TEST_ACTOR
  )
})

afterAll(() => {
  vi.useRealTimers()
})

describe('Rest swap request', () => {
  test('Lists the days off and the workdays still to come, up to the end of the next month', async () => {
    const { restDates, newRestDates } =
      await employeeRequestModel.findRestSwapOptions({
        companyId,
        userId: user.id
      })

    expect(restDates.slice(0, 4)).toEqual([
      '2026-11-21',
      '2026-11-22',
      '2026-11-28',
      '2026-11-29'
    ])
    expect(restDates.at(-1)).toBe('2026-12-27')
    expect(newRestDates.slice(0, 4)).toEqual([
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-23'
    ])
    expect(newRestDates.at(-1)).toBe('2026-12-31')
  })

  test('Saves a pending request, without touching the schedule', async () => {
    const request = await requestSwap('2026-11-21', '2026-11-25')

    expect(request).toMatchObject({
      type: 'rest-swap',
      status: 'pending',
      startDate: '2026-11-21',
      endDate: '2026-11-21',
      newRestDate: '2026-11-25',
      note: 'Casamento da minha irmã'
    })
    expect(await findAdjustments()).toEqual([])
  })

  test('Refuses a day off that is not one, a new day that is not a workday, past days and holidays', async () => {
    await shiftAssignmentModel.saveAdjustment(
      { companyId, userId: user.id, date: '2026-11-27', kind: 'off' },
      TEST_ACTOR
    )

    expect(
      await getFieldErrors(requestSwap('2026-11-23', '2026-11-24'))
    ).toEqual([
      { path: 'restDate', message: 'Esse dia não é uma folga da sua escala' }
    ])
    expect(
      await getFieldErrors(requestSwap('2026-11-28', '2026-11-29'))
    ).toEqual([
      {
        path: 'newRestDate',
        message: 'Esse dia não é de trabalho na sua escala'
      }
    ])
    expect(
      await getFieldErrors(requestSwap('2026-11-15', '2026-11-24'))
    ).toEqual([{ path: 'restDate', message: 'Escolha um dia depois de hoje' }])
    expect(
      await getFieldErrors(requestSwap('2026-11-28', '2026-11-20'))
    ).toEqual([{ path: 'newRestDate', message: 'Esse dia é feriado' }])
    expect(
      await getFieldErrors(requestSwap('2026-11-28', '2026-11-27'))
    ).toEqual([
      {
        path: 'newRestDate',
        message: 'Esse dia já foi ajustado pelo RH'
      }
    ])
  })

  test('Asks for the note and refuses a day of a pending swap', async () => {
    expect(
      await getFieldErrors(requestSwap('2026-11-28', '2026-11-24', ''))
    ).toEqual([{ path: 'note', message: 'Informe a justificativa' }])
    expect(
      await getFieldErrors(requestSwap('2026-11-28', '2026-11-25'))
    ).toEqual([
      {
        path: 'restDate',
        message: 'Você já tem uma troca de folga pendente com um desses dias'
      }
    ])
  })

  test('Warns of what approving the swap breaks, without the breaks the plan already had', async () => {
    const requests = await employeeRequestModel.findManyByCompany({
      companyId,
      status: 'pending'
    })

    const warnings = await employeeRequestModel.findRestSwapWarningsByRequest({
      companyId,
      requests
    })

    // The week of the swap gets 6 workdays of 8 hours, over the 44 hours of the CF/88
    expect(warnings.get(requests[0].id)).toEqual([
      {
        type: 'regime-limit',
        limit: 'weekly',
        mode: 'week',
        date: '2026-11-16',
        minutes: 48 * 60,
        limitMinutes: 44 * 60
      }
    ])
  })

  test('Saves the two days of the swap, linked to each other and to the request, with their events', async () => {
    const [request] = await employeeRequestModel.findManyByCompany({
      companyId,
      status: 'pending'
    })

    const approved = await employeeRequestModel.approve(
      { id: request.id, companyId },
      actor
    )

    expect(approved.status).toBe('approved')
    expect(await findAdjustments()).toEqual([
      {
        date: '2026-11-21',
        kind: 'work',
        origin: 'request',
        linkedDate: '2026-11-25',
        employeeRequestId: request.id
      },
      {
        date: '2026-11-25',
        kind: 'off',
        origin: 'request',
        linkedDate: '2026-11-21',
        employeeRequestId: request.id
      },
      {
        date: '2026-11-27',
        kind: 'off',
        origin: 'manual',
        linkedDate: null,
        employeeRequestId: null
      }
    ])
    const saturday = await findDay('2026-11-21')
    expect(saturday).toMatchObject({
      kind: 'work',
      pairs: [
        { entry: 480, exit: 720 },
        { entry: 780, exit: 1020 }
      ]
    })
    const wednesday = await findDay('2026-11-25')
    expect(wednesday.kind).toBe('off')
    expect(
      await employeeRequestModel.findRestSwapAdjustments({
        companyId,
        userId: user.id,
        initialDate: '2026-11-01',
        finalDate: '2026-11-30'
      })
    ).toEqual([
      {
        date: '2026-11-21',
        kind: 'work',
        linkedDate: '2026-11-25',
        note: 'Casamento da minha irmã'
      },
      {
        date: '2026-11-25',
        kind: 'off',
        linkedDate: '2026-11-21',
        note: 'Casamento da minha irmã'
      }
    ])
    // The log reads the current month by the real clock, which saved the events
    vi.useRealTimers()
    const { events } = await auditEventModel.findMany({
      companyId,
      entityType: 'shift-adjustment'
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${TODAY}T12:00:00-03:00`))
    expect(
      events
        .filter(({ actorName }) => actorName === actor.name)
        .map(({ action }) => action)
    ).toEqual(['create', 'create'])
  })

  test('Refuses the approval when a day was adjusted since, saving nothing', async () => {
    const request = await requestSwap('2026-12-05', '2026-12-09')
    await shiftAssignmentModel.saveAdjustment(
      { companyId, userId: user.id, date: '2026-12-09', kind: 'off' },
      TEST_ACTOR
    )

    await expect(
      employeeRequestModel.approve({ id: request.id, companyId }, actor)
    ).rejects.toThrow(EmployeeRequestRestSwapError)
    const saturday = await findDay('2026-12-05')
    expect(saturday).toMatchObject({ kind: 'off', adjusted: false })
    const [saved] = await employeeRequestModel.findManyByCompany({
      companyId,
      status: 'pending'
    })
    expect(saved.id).toBe(request.id)
    await employeeRequestModel.refuse(
      { id: request.id, companyId, reviewNote: 'O dia já foi ajustado' },
      actor
    )
  })

  test('Keeps the swap when a rest rule generates the month', async () => {
    const [assignment] = await shiftAssignmentModel.findManyByUserId({
      userId: user.id,
      companyId
    })
    await restRuleModel.create({
      companyId,
      name: 'Folga na janela',
      shiftPatternIds: [assignment.shiftPatternId],
      windowStartDay: '5',
      windowEndDay: '25',
      distances: '1, 2, 3, 4, 5, 6, 7',
      holidayRest: 'window'
    })

    await restRuleModel.generate({ companyId, month: '2026-11' }, TEST_ACTOR)

    const adjustments = await findAdjustments()
    expect(adjustments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          date: '2026-11-21',
          kind: 'work',
          origin: 'request'
        }),
        expect.objectContaining({
          date: '2026-11-25',
          kind: 'off',
          origin: 'request'
        })
      ])
    )
    expect(adjustments.some(({ origin }) => origin === 'rule')).toBe(true)
  })

  test('Removes both days of the swap when one of them is removed', async () => {
    const adjustments = await shiftAssignmentModel.findAdjustmentsByUserId({
      userId: user.id,
      companyId
    })
    const swapDay = adjustments.find(({ date }) => date === '2026-11-25')!

    await shiftAssignmentModel.removeAdjustment(
      { id: swapDay.id, companyId },
      TEST_ACTOR
    )

    const remaining = await findAdjustments()
    expect(remaining.filter(({ origin }) => origin === 'request')).toEqual([])
  })

  test('Refuses to request or approve a swap in a closed period of the hours bank', async () => {
    const request = await requestSwap('2026-11-22', '2026-11-26')
    await hoursBankModel.start({ companyId, date: '2026-11-23' }, TEST_ACTOR)

    await expect(
      employeeRequestModel.approve({ id: request.id, companyId }, actor)
    ).rejects.toThrow(EmployeeRequestClosedError)
    expect(
      await getFieldErrors(requestSwap('2026-11-21', '2026-11-30'))
    ).toEqual([
      {
        path: 'restDate',
        message: 'Essa data está num período fechado do banco de horas'
      }
    ])
  })
})
