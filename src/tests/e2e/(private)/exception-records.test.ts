import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

// The records by exception only last this day, so the other tests of the mocked company keep the rules of the law
const DATE = '2024-04-02'
const NEXT_DATE = '2024-04-03'

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  await orchestrator.createRegimeVersion({
    companyId,
    startDate: DATE,
    exceptionBasis: 'collective'
  })
  await orchestrator.createRegimeVersion({
    companyId,
    startDate: NEXT_DATE,
    exceptionBasis: 'none'
  })
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[9]
  await orchestrator.assignShift({
    companyId,
    userId: user.id,
    startDate: DATE,
    endDate: DATE,
    days: [['08:00', '12:00', '13:00', '17:00']]
  })
})

test.describe('Records by exception', () => {
  test('Registers and removes the absence of a day worked by the schedule', async ({
    page
  }) => {
    await page.goto(
      `/registros-de-ponto?${new URLSearchParams({ funcionario: user.id, inicio: DATE, fim: DATE })}`
    )
    const table = page.getByRole('table', { name: 'Registros de ponto' })
    const menu = page.getByRole('button', { name: 'Ações de 02/04/2024' })
    const scheduleCells = table.getByRole('cell', {
      name: '(cumprido pela escala, sem batida)'
    })
    const absence = table.getByText('No salário')
    await expect(scheduleCells).toHaveCount(4)

    await menu.click()
    await page.getByRole('menuitem', { name: 'Registrar falta' }).click()
    await expect(absence).toBeVisible()
    await expect(scheduleCells).toHaveCount(0)

    await menu.click()
    await page.getByRole('menuitem', { name: 'Remover falta' }).click()
    await expect(absence).toHaveCount(0)
    await expect(scheduleCells).toHaveCount(4)
  })
})
