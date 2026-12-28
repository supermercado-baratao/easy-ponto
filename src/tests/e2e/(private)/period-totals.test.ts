import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

// Before the mocked AFD, so the employee has only the punches created here
const PERIOD = { inicio: '2023-03-06', fim: '2023-03-10' }

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[6]
  await orchestrator.assignShift({
    companyId,
    userId: user.id,
    startDate: PERIOD.inicio,
    endDate: '2023-03-12',
    days: [
      ...Array.from({ length: 5 }, () => ['07:00', '11:00', '13:00', '17:00']),
      [],
      []
    ]
  })
  await punchRecordModel.createManyNonExistentInAfd(
    ['07:10', '11:00', '13:00', '16:50'].map((time) => ({
      companyId,
      userId: user.id,
      datetime: new Date(`${PERIOD.inicio}T${time}:00.000Z`),
      reason: 'Esqueceu de bater o ponto'
    }))
  )
})

test.describe('Period totals', () => {
  test('Shows the totals of each employee and downloads them as a spreadsheet', async ({
    page
  }) => {
    await page.goto(`/totais-do-periodo?${new URLSearchParams(PERIOD)}`)
    const table = page.getByRole('table', {
      name: 'Totais de 06/03/2023 a 10/03/2023'
    })
    const row = table.getByRole('row', { name: user.name })
    await expect(table.getByRole('row')).toHaveCount(3)
    const headers = await table.getByRole('columnheader').allTextContents()
    const getCell = (name: string) =>
      row.getByRole('cell').nth(headers.indexOf(name) - 1)

    await expect(getCell('Carga prevista')).toHaveText('40:00')
    await expect(getCell('Faltas')).toHaveText('32:00')
    await expect(getCell('Dias de falta')).toHaveText('4')
    await expect(getCell('Atrasos')).toHaveText('00:10')
    await expect(getCell('Saídas antecipadas')).toHaveText('00:10')
    await expect(table.getByRole('rowheader', { name: 'Total' })).toBeVisible()

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Baixar planilha' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe(
      'totais_2023-03-06_2023-03-10.xlsx'
    )

    await expect(
      row.getByRole('link', { name: `Registros de ponto de ${user.name}` })
    ).toHaveAttribute(
      'href',
      `/registros-de-ponto?${new URLSearchParams({ funcionario: user.id, inicio: PERIOD.inicio, fim: PERIOD.fim })}`
    )
  })
})
