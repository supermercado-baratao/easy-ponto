import { expect, test } from '@playwright/test'

import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

let name: string

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  name = users[10].name
})

test.describe('Standby periods', () => {
  test('Creates, edits and removes a period', async ({ page }) => {
    await page.goto('/sobreaviso?mes=2024-05')
    await expect(
      page.getByText('Nenhum período cadastrado em maio de 2024')
    ).toBeVisible()

    await page.getByRole('button', { name: 'Cadastrar período' }).click()
    const createSheet = page.getByRole('dialog', { name: 'Cadastrar período' })
    await createSheet.getByRole('combobox', { name: 'Funcionário' }).click()
    await page.getByRole('option', { name, exact: true }).click()
    await createSheet.getByRole('combobox', { name: 'Tipo' }).click()
    await page.getByRole('option', { name: 'Prontidão' }).click()
    await createSheet
      .getByRole('checkbox', { name: 'Há facilidade de alimentação no local' })
      .click()
    await createSheet.getByLabel('Data de início').fill('2024-05-06')
    await createSheet.getByLabel('Horário de início').fill('08:00')
    await createSheet.getByLabel('Data de fim').fill('2024-05-06')
    await createSheet.getByLabel('Horário de fim').fill('21:00')
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      createSheet.getByText('O período deve ter no máximo 12 horas')
    ).toBeVisible()
    await expect(
      createSheet.getByRole('checkbox', {
        name: 'Há facilidade de alimentação no local'
      })
    ).not.toBeChecked()

    await createSheet.getByLabel('Horário de fim').fill('18:00')
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(createSheet).toBeHidden()
    const cells = page
      .getByRole('table', { name: 'Períodos de maio de 2024' })
      .getByRole('row', { name })
      .locator('th, td')
    await expect(cells).toHaveText([
      name,
      'Prontidão',
      '06/05/2024 08:00',
      '06/05/2024 18:00',
      '10:00',
      '00:00',
      '09:00',
      'Sem facilidade de alimentação',
      ''
    ])

    const label = `prontidão de ${name} em 06/05/2024 08:00`
    await page.getByRole('button', { name: `Editar ${label}` }).click()
    const editSheet = page.getByRole('dialog', { name: 'Editar período' })
    await editSheet.getByLabel('Horário de fim').fill('12:00')
    await editSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(editSheet).toBeHidden()
    await expect(cells.nth(6)).toHaveText('04:00')

    await page.getByRole('button', { name: `Remover ${label}` }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(
      page.getByText('Nenhum período cadastrado em maio de 2024')
    ).toBeVisible()
  })
})
