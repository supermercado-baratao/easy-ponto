import { expect, test } from '@playwright/test'

import { deviceUsers } from '@/tests/_mocks/device-users'

const { name } = deviceUsers.at(-1)!

test.describe('Users', () => {
  test('Edits the status, the dismissal date, the dismissal reason, the sex and the contract type of a user and filters the list by them', async ({
    page
  }) => {
    await page.goto('/funcionarios')
    const table = page.getByRole('table', { name: 'Funcionários' })
    await expect(table.locator('tbody tr')).toHaveCount(deviceUsers.length)

    await table.getByRole('button', { name: `Editar ${name}` }).click()
    const sheet = page.getByRole('dialog', { name: 'Editar funcionário' })
    await sheet.getByLabel('Cargo na folha', { exact: true }).fill('Repositor')
    await sheet.getByRole('combobox', { name: 'Situação' }).click()
    await page.getByRole('option', { name: 'Desligado' }).click()
    await sheet.getByRole('combobox', { name: 'Sexo' }).click()
    await page.getByRole('option', { name: 'Feminino' }).click()
    await sheet.getByRole('combobox', { name: 'Tipo de contrato' }).click()
    await page.getByRole('option', { name: 'Sem controle de jornada' }).click()
    await sheet.getByRole('combobox', { name: 'Inciso do art. 62' }).click()
    await page
      .getByRole('option', { name: 'Cargo de gestão (art. 62, II)' })
      .click()
    await sheet.getByLabel('Admissão').fill('2025-02-03')
    await sheet.getByLabel('Data do desligamento').fill('2026-08-31')
    await sheet
      .getByRole('combobox', { name: 'Motivo do desligamento' })
      .click()
    await page.getByRole('option', { name: 'Pedido de demissão' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()

    await expect(table.locator('tbody tr')).toHaveCount(deviceUsers.length - 1)
    await expect(
      table.getByRole('row', { name: new RegExp(name) })
    ).toHaveCount(0)

    await page.getByRole('combobox', { name: 'Situação' }).click()
    await page.getByRole('option', { name: 'Desligado' }).click()
    await page.getByRole('button', { name: 'Filtrar' }).click()
    await expect(page).toHaveURL(/\/funcionarios\?situacao=desligado$/)
    await expect(
      table.getByRole('row', { name: new RegExp(name) }).locator('th, td')
    ).toHaveText([
      `Registros de ponto de ${name}`,
      'Repositor',
      '—',
      '—',
      '—',
      '03/02/2025',
      'Sem controle de jornada · Cargo de gestão (art. 62, II)',
      '—',
      'DesligadoEm 31/08/2026 · Pedido de demissão',
      ''
    ])
    await table.getByRole('button', { name: `Editar ${name}` }).click()
    await expect(sheet.getByRole('combobox', { name: 'Sexo' })).toContainText(
      'Feminino'
    )
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await expect(sheet).toBeHidden()

    await page.getByLabel('Nome').fill(name.slice(0, 4).toUpperCase())
    await page.getByRole('combobox', { name: 'Cargo na folha' }).click()
    await page.getByRole('option', { name: 'Repositor' }).click()
    await page.getByRole('combobox', { name: 'Contrato' }).click()
    await page.getByRole('option', { name: 'Sem controle de jornada' }).click()
    await page.getByRole('button', { name: 'Filtrar' }).click()
    await expect(page).toHaveURL(/cargo=Repositor.*contrato=sem-controle/)
    await expect(table.locator('tbody tr')).toHaveCount(1)

    await page.getByRole('combobox', { name: 'Contrato' }).click()
    await page.getByRole('option', { name: 'Aprendiz' }).click()
    await page.getByRole('button', { name: 'Filtrar' }).click()
    await expect(page).toHaveURL(/contrato=aprendiz/)
    await expect(
      page.getByText('Nenhum funcionário encontrado com esses filtros')
    ).toBeVisible()
    await page.getByRole('combobox', { name: 'Contrato' }).click()
    await page.getByRole('option', { name: 'Todos' }).click()

    await page.getByLabel('Nome').fill('nobody with this name')
    await page.getByRole('button', { name: 'Filtrar' }).click()
    await expect(page).toHaveURL(/nome=nobody/)
    await expect(
      page.getByText('Nenhum funcionário encontrado com esses filtros')
    ).toBeVisible()
  })
})
