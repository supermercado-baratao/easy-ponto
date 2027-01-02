import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

// Before the mocked AFD, so the employees have only the punches created here
const DATE = '2023-01-10'

let absent: User
let present: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  absent = users[15]
  present = users[16]
  for (const user of [absent, present]) {
    await orchestrator.assignShift({
      companyId,
      userId: user.id,
      startDate: DATE,
      endDate: DATE,
      days: [['07:00', '11:00', '13:00', '17:00']]
    })
  }
  await punchRecordModel.createManyNonExistentInAfd(
    ['07:30', '11:00', '13:00', '17:00'].map((time) => ({
      companyId,
      userId: present.id,
      datetime: new Date(`${DATE}T${time}:00.000Z`),
      reason: 'Esqueceu de bater o ponto'
    }))
  )
})

test.describe('Daily attendance', () => {
  test('Filters the employees by the count of a situation and opens the day menu of each one', async ({
    page
  }) => {
    await page.goto(`/ponto-diario?data=${DATE}`)
    const table = page.getByRole('table', { name: 'Situação no dia' })
    const absentRow = table.getByRole('row', { name: absent.name })
    const presentRow = table.getByRole('row', { name: present.name })
    await expect(presentRow.getByText('Encerrado')).toBeVisible()
    await expect(presentRow.getByText('Atrasado')).toBeVisible()
    await expect(presentRow.getByRole('cell', { name: '00:30' })).toBeVisible()
    await expect(absentRow.getByText('Ausente')).toBeVisible()

    const counts = page.getByRole('navigation', { name: 'Situações do dia' })
    await counts.getByRole('link', { name: /Ausente/ }).click()
    await expect(page).toHaveURL(/estado=ausente/)
    await expect(absentRow).toBeVisible()
    await expect(presentRow).toHaveCount(0)

    await absentRow
      .getByRole('button', { name: `Ações de ${absent.name}` })
      .click()
    await page.getByRole('menuitem', { name: 'Justificar' }).click()
    const sheet = page.getByRole('dialog', { name: 'Justificar ausência' })
    await expect(sheet.getByText(absent.name)).toBeVisible()
  })

  test('Keeps the punches open when a punch takes the employee out of the count picked', async ({
    page
  }) => {
    await page.goto(`/ponto-diario?data=${DATE}&estado=ausente`)
    const table = page.getByRole('table', { name: 'Situação no dia' })
    await table.getByRole('button', { name: `Ações de ${absent.name}` }).click()
    await page.getByRole('menuitem', { name: 'Tratar batidas' }).click()
    const sheet = page.getByRole('dialog', { name: 'Batidas de 10/01/2023' })
    await sheet.getByLabel('Horário').fill('07:00')
    await sheet.getByRole('combobox', { name: 'Motivo' }).click()
    await page.getByRole('option', { name: 'Esquecimento' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Batida das 07:00 incluída.')).toBeVisible()

    await expect(page.getByText('Ninguém nessa situação')).toBeVisible()
    const punches = sheet.getByRole('list', { name: 'Batidas do dia' })
    await expect(punches.getByRole('listitem')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(
      page.getByRole('heading', { name: 'Situação no dia' })
    ).toBeFocused()
  })
})
