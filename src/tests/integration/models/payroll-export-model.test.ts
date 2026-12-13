import { beforeAll, describe, expect, test } from 'vitest'
import * as xlsx from 'xlsx'
import { z } from 'zod'

import type { User } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { auditEventModel } from '@/models/audit-event/model'
import { companyModel } from '@/models/company/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { PayrollExportIncompleteError } from '@/models/payroll-export/errors'
import { payrollExportModel } from '@/models/payroll-export/model'
import { standbyPeriodModel } from '@/models/standby-period/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const PERIOD = { initialDate: '2026-10-05', finalDate: '2026-10-10' }
const NO_PERCENTAGES = { payablePercentages: [], nightPercentages: [] }

let companyId: string
let numbered: User
let unnumbered: User

const createOnCall = (userId: string) =>
  standbyPeriodModel.create({
    companyId,
    userId,
    type: 'on-call',
    startDate: '2026-10-05',
    startTime: '20:00',
    endDate: '2026-10-06',
    endTime: '06:00'
  })

const exportSpreadsheet = async () => {
  const { content } = await payrollExportModel.generate({
    companyId,
    format: 'generic-spreadsheet',
    ...PERIOD
  })
  const workbook = xlsx.read(content, { type: 'array' })
  return xlsx.utils.sheet_to_json<unknown[]>(
    workbook.Sheets[workbook.SheetNames[0]],
    { header: 1 }
  )
}

const getErrorPaths = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    if (error instanceof z.ZodError) {
      return error.issues.map(({ path }) => path[0])
    }
    throw error
  }
  return []
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId).map(
      (user, index) => ({ ...user, payrollNumber: index === 0 ? '0012' : null })
    )
  )
  const users = await userModel.findManyByCompanyId(companyId)
  numbered = users.find(({ payrollNumber }) => payrollNumber === '0012')!
  unnumbered = users.find(({ payrollNumber }) => payrollNumber === null)!
})

describe('payrollExportModel.findCodes', () => {
  test('Lists the percentages of the company bands besides the events without one', async () => {
    await journeyRulesModel.saveOvertimeBands(
      {
        companyId,
        'workday-1-percentage': '60',
        'day-off-1-percentage': '100',
        'holiday-1-percentage': '100'
      },
      TEST_ACTOR
    )
    const codes = await payrollExportModel.findCodes(companyId, NO_PERCENTAGES)
    expect(codes).toContainEqual({
      event: 'payable',
      percentage: 60,
      code: null
    })
    expect(codes).toContainEqual({
      event: 'payable',
      percentage: 100,
      code: null
    })
    expect(codes).toContainEqual({
      event: 'on-call',
      percentage: null,
      code: null
    })
  })
})

describe('payrollExportModel.saveCodes', () => {
  test('Replaces the codes and logs the change', async () => {
    await payrollExportModel.saveCodes(
      { companyId, 'code-payable-60': '101', 'code-standby': '501' },
      TEST_ACTOR
    )
    await payrollExportModel.saveCodes(
      { companyId, 'code-payable-60': '102', 'code-standby': ' ' },
      TEST_ACTOR
    )

    const codes = await payrollExportModel.findCodes(companyId, NO_PERCENTAGES)
    expect(codes.filter(({ code }) => code !== null)).toEqual([
      { event: 'payable', percentage: 60, code: '102' }
    ])
    const today = wallClockNow().format('YYYY-MM-DD')
    const { events } = await auditEventModel.findMany({
      companyId,
      initialDate: today,
      finalDate: today,
      entityType: 'payroll-event-codes'
    })
    expect(events[0]).toMatchObject({
      action: 'update',
      before: { 'code-payable-60': '101', 'code-standby': '501' },
      after: { 'code-payable-60': '102', 'code-standby': null }
    })
  })

  test('Refuses a field of no event and a code too long', async () => {
    const save = payrollExportModel.saveCodes(
      { companyId, 'code-unknown': '1', 'code-on-call': 'X'.repeat(21) },
      TEST_ACTOR
    )
    expect(await getErrorPaths(save)).toEqual(['code-unknown', 'code-on-call'])
  })
})

describe('payrollExportModel.generate', () => {
  test('Refuses a value without a code or a payroll number', async () => {
    await createOnCall(numbered.id)
    await createOnCall(unnumbered.id)

    const promise = payrollExportModel.generate({
      companyId,
      format: 'generic-spreadsheet',
      ...PERIOD
    })
    await expect(promise).rejects.toBeInstanceOf(PayrollExportIncompleteError)
    await expect(promise).rejects.toMatchObject({
      cause: {
        usersWithoutPayrollNumber: [unnumbered.name],
        eventsWithoutCode: [{ event: 'on-call', percentage: null }]
      }
    })
  })

  test('Writes the payroll number, the code and the hours of each value', async () => {
    await userModel.updateMany([{ id: unnumbered.id, payrollNumber: '0034' }])
    await payrollExportModel.saveCodes(
      { companyId, 'code-on-call': '601' },
      TEST_ACTOR
    )

    const [header, ...rows] = await exportSpreadsheet()
    expect(header).toEqual(['Matrícula', 'Código', 'Quantidade'])
    expect(rows).toHaveLength(2)
    expect(rows).toEqual(
      expect.arrayContaining([
        ['0012', '601', 10],
        ['0034', '601', 10]
      ])
    )
  })

  test('Refuses an unknown format', async () => {
    await expect(
      payrollExportModel.generate({ companyId, format: 'other', ...PERIOD })
    ).rejects.toBeInstanceOf(z.ZodError)
  })
})
