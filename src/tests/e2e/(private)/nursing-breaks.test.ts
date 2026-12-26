import { expect, test } from '@playwright/test'

import { userModel } from '@/models/user/model'
import { whileEmployeesRefreshIsHeld } from '@/tests/_utils/held-refresh'
import orchestrator from '@/tests/orchestrator'

let name: string

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  name = users[12].name
})

test.describe('Nursing breaks', () => {
  test('Creates, edits and removes a period', async ({ page }) => {
    await page.goto('/funcionarios')
    await page
      .getByRole('table', { name: 'Funcionários' })
      .getByRole('button', { name: `Amamentação de ${name}` })
      .click()
    const sheet = page.getByRole('dialog')
    await expect(
      sheet.getByText('Nenhum período de amamentação cadastrado')
    ).toBeVisible()

    await sheet.getByRole('button', { name: 'Novo período' }).click()
    await expect(sheet.getByLabel('Início', { exact: true })).toBeFocused()
    await sheet.getByLabel('Início', { exact: true }).fill('2024-05-06')
    await sheet.getByLabel('Fim', { exact: true }).fill('2024-08-31')
    await sheet.getByLabel('Início do 1º descanso').fill('09:00')
    await sheet.getByLabel('Início do 2º descanso (opcional)').fill('09:10')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      sheet.getByText(
        'Os descansos devem começar com pelo menos 30 minutos de diferença'
      )
    ).toBeVisible()
    await expect(sheet.getByLabel('Início do 1º descanso')).toHaveValue('09:00')

    await sheet.getByLabel('Início do 2º descanso (opcional)').fill('15:00')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      page.getByText('Período de amamentação salvo com sucesso!')
    ).toBeVisible()
    const periods = sheet.getByRole('list', {
      name: 'Períodos de amamentação'
    })
    await expect(periods.getByRole('listitem')).toHaveText([
      /De 06\/05\/2024 a 31\/08\/2024\s*Descansos às 09:00 e 15:00/
    ])

    const description = 'de 06/05/2024 a 31/08/2024'
    await sheet
      .getByRole('button', { name: `Editar o período ${description}` })
      .click()
    await sheet.getByLabel('Início do 2º descanso (opcional)').fill('')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(periods.getByRole('listitem')).toHaveText([
      /Descansos às 09:00$/
    ])

    await sheet
      .getByRole('button', { name: `Remover o período ${description}` })
      .click()
    await whileEmployeesRefreshIsHeld(async () => {
      await page
        .getByRole('alertdialog', { name: 'Remover o período de amamentação?' })
        .getByRole('button', { name: 'Remover' })
        .click()
      await expect(
        sheet.getByText('Nenhum período de amamentação cadastrado')
      ).toBeVisible()
      await expect(
        sheet.getByRole('button', { name: 'Novo período' })
      ).toBeFocused()
    })
  })
})
