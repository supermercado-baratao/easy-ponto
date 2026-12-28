import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

// Before the mocked AFD, so the day has only the punches created here
const DATE = '2024-02-07'
const FIRST_NSR = 900_201

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[11]
  await orchestrator.assignShift({
    companyId,
    userId: user.id,
    startDate: DATE,
    endDate: DATE,
    days: [['08:00', '12:00', '13:00', '17:00']]
  })
  const deviceId = await orchestrator.findMockedDeviceId()
  await punchRecordModel.createManyExistentsInAfd(
    ['08:30', '12:00', '13:00', '17:30'].map((time, index) => ({
      companyId,
      deviceId,
      userId: user.id,
      datetime: new Date(`${DATE}T${time}:00Z`),
      afdDatetime: new Date(`${DATE}T${time}:00Z`),
      nsr: FIRST_NSR + index,
      registrationType: '3',
      hexadecimalCheckDigit: 'abcd'
    }))
  )
})

test.describe('Schedule acceptance', () => {
  test('Accepts the schedule of a day with a note and undoes it', async ({
    page
  }) => {
    await page.goto(
      `/registros-de-ponto?${new URLSearchParams({ funcionario: user.id, inicio: DATE, fim: DATE })}`
    )
    const table = page.getByRole('table', { name: 'Registros de ponto' })
    const menu = page.getByRole('button', { name: 'Ações de 07/02/2024' })
    const alert = table.getByText(/^Batida fora do horário da escala/)
    const accepted = table.getByText('Horário aceito')
    await expect(alert).toBeVisible()

    await menu.click()
    await page.getByRole('menuitem', { name: 'Aceitar horário do dia' }).click()
    const dialog = page.getByRole('dialog', {
      name: 'Aceitar horário do dia'
    })
    await dialog
      .getByRole('textbox', { name: 'Observação (opcional)' })
      .fill('Consulta médica')
    await dialog.getByRole('button', { name: 'Aceitar o horário' }).click()
    await expect(dialog).toBeHidden()
    await expect(alert).toHaveCount(0)
    await expect(accepted).toBeVisible()
    await expect(table.getByText('Consulta médica')).toBeVisible()

    await menu.click()
    await page
      .getByRole('menuitem', { name: 'Desfazer horário aceito' })
      .click()
    await expect(accepted).toHaveCount(0)
    await expect(alert).toBeVisible()
  })
})
