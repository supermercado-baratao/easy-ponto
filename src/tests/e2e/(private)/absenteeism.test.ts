import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { holidayModel } from '@/models/holiday/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

// Before the mocked AFD, so the employee has only the punches created here
const PERIOD = { inicio: '2023-02-06', fim: '2023-02-10' }

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[17]
  await orchestrator.assignShift({
    companyId,
    userId: user.id,
    startDate: PERIOD.inicio,
    endDate: '2023-02-12',
    days: [
      ...Array.from({ length: 5 }, () => ['07:00', '11:00', '13:00', '17:00']),
      [],
      []
    ]
  })
  const types = await justificationTypeModel.findManyByCompanyId(companyId)
  await justificationModel.create(
    {
      companyId,
      userId: user.id,
      typeId: types.find(({ name }) => name === 'Atestado médico')!.id,
      startDate: '2023-02-07',
      endDate: '2023-02-07'
    },
    TEST_ACTOR
  )
  await holidayModel.create(
    {
      companyId,
      date: '2023-02-08',
      name: 'Feriado do teste de absenteísmo',
      scope: 'municipal',
      recurrence: 'once'
    },
    TEST_ACTOR
  )
  await punchRecordModel.createManyNonExistentInAfd(
    [
      '2023-02-06T07:30',
      '2023-02-06T11:00',
      '2023-02-06T13:00',
      '2023-02-06T17:00',
      '2023-02-08T07:00',
      '2023-02-08T11:00'
    ].map((datetime) => ({
      companyId,
      userId: user.id,
      datetime: new Date(`${datetime}:00.000Z`),
      reason: 'Esqueceu de bater o ponto'
    }))
  )
})

test.describe('Absenteeism', () => {
  test('Shows the absenteeism of the period and downloads it as a spreadsheet', async ({
    page
  }) => {
    await page.goto(
      `/absenteismo?${new URLSearchParams({ ...PERIOD, nome: user.name })}`
    )
    const usersTable = page.getByRole('table', {
      name: 'Absenteísmo por funcionário'
    })
    const row = usersTable.getByRole('row', { name: user.name })
    // `allTextContents` doesn't wait, and without the headers each cell would be another column
    await expect(row).toBeVisible()
    const headers = await usersTable.getByRole('columnheader').allTextContents()
    const getCell = (name: string) =>
      row.getByRole('cell').nth(headers.indexOf(name) - 1)

    await expect(getCell('Carga prevista')).toHaveText('32:00')
    await expect(getCell('Faltas injustificadas')).toHaveText('16:00')
    await expect(getCell('Atrasos')).toHaveText('00:30')
    await expect(getCell('Ausências justificadas')).toHaveText('08:00')
    await expect(getCell('Total de ausências')).toHaveText('24:30')
    await expect(getCell('Taxa de absenteísmo')).toHaveText('76,56%')

    await expect(
      page
        .getByRole('table', { name: 'Absenteísmo por mês' })
        .getByRole('row', { name: 'fevereiro de 2023' })
    ).toBeVisible()
    await expect(
      page
        .getByRole('table', { name: 'Justificativas por tipo' })
        .getByRole('row', { name: user.name })
        .getByRole('cell')
    ).toHaveText(['1', '08:00'])
    await expect(
      page
        .getByRole('table', { name: 'Feriados com marcações' })
        .getByRole('row', { name: user.name })
    ).toContainText('04:00')

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Baixar planilha' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe(
      'absenteismo_2023-02-06_2023-02-10.xlsx'
    )
  })
})
