import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

// Before the mocked AFD, so the day has only the punches created here
const DATE = '2024-02-06'
const FIRST_NSR = 900_101

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[9]
  await orchestrator.assignShift({
    companyId,
    userId: user.id,
    startDate: DATE,
    endDate: DATE,
    days: [['08:00', '12:00', '13:00', '17:00']],
    preAssignedBreak: true
  })
  const deviceId = await orchestrator.findMockedDeviceId()
  await punchRecordModel.createManyExistentsInAfd(
    ['08:00', '17:00'].map((time, index) => ({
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

test.describe('Ungranted break', () => {
  test('Marks and unmarks the pre-assigned break of a day as not granted', async ({
    page
  }) => {
    await page.goto(
      `/registros-de-ponto?${new URLSearchParams({ funcionario: user.id, inicio: DATE, fim: DATE })}`
    )
    const table = page.getByRole('table', { name: 'Registros de ponto' })
    const menu = page.getByRole('button', { name: 'Ações de 06/02/2024' })
    const preAssignedCells = table.getByRole('cell', {
      name: '(intervalo pré-assinalado)'
    })
    const note = table.getByText('Intervalo não concedido')
    await expect(preAssignedCells).toHaveCount(2)

    await menu.click()
    await page
      .getByRole('menuitem', { name: 'Marcar intervalo como não concedido' })
      .click()
    await expect(note).toBeVisible()
    await expect(preAssignedCells).toHaveCount(0)

    await menu.click()
    await page
      .getByRole('menuitem', { name: 'Desfazer intervalo não concedido' })
      .click()
    await expect(note).toHaveCount(0)
    await expect(preAssignedCells).toHaveCount(2)
  })
})
