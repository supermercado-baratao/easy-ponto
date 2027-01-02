import { readFile } from 'node:fs/promises'

import { expect, type Locator, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

// After the last mocked punch (2026-03-25): with hundreds of punches in the period, `next dev` takes
// longer than the test timeout to render the report after each action
const PERIOD = { inicio: '2026-04-06', fim: '2026-04-11' }

// The columns without values in the period are hidden by default, so their position changes with the data
const findCell = async (
  table: Locator,
  row: Locator,
  header: string
): Promise<Locator> => {
  const headers = await table.getByRole('columnheader').allTextContents()
  return row.locator('th, td').nth(headers.indexOf(header))
}

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[7]
})

test.describe('Hours report', () => {
  test('Adds an adjustment to the balance and closes and reopens the period', async ({
    page
  }) => {
    await page.goto(`/relatorio-de-horas?${new URLSearchParams(PERIOD)}`)
    const table = page.getByRole('table', { name: 'Relatório de horas' })
    const row = table.getByRole('row').filter({ hasText: user.name })

    await row.getByRole('button', { name: `Ações de ${user.name}` }).click()
    await page.getByRole('menuitem', { name: 'Adicionar ajuste' }).click()
    const sheet = page.getByRole('dialog', { name: 'Adicionar ajuste' })
    await expect(sheet.getByLabel('Data')).toHaveValue(
      dayjs(PERIOD.fim).format('DD/MM/YYYY')
    )
    await sheet.getByLabel('Horas').fill('00:00')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet.getByText('O ajuste não pode ser zero')).toBeVisible()
    await expect(sheet.getByText('Informe o motivo')).toBeVisible()

    await sheet.getByLabel('Horas').fill('01:30')
    await sheet.getByLabel('Motivo').fill('Hora extra autorizada')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()
    await expect(
      table.getByRole('columnheader', { name: 'Ajustes' })
    ).toBeVisible()
    await expect(await findCell(table, row, 'Ajustes')).toHaveText('01:30')
    await expect(await findCell(table, row, 'Saldo')).toHaveText('01:30')

    await page.getByRole('button', { name: 'Colunas' }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Ajustes' }).click()
    await page.keyboard.press('Escape')
    await expect(
      table.getByRole('columnheader', { name: 'Ajustes' })
    ).toBeHidden()
    await page.reload()
    await expect(
      page.getByText('Há valores no período em uma coluna oculta: Ajustes.')
    ).toBeVisible()
    await page.getByRole('button', { name: 'Mostrar a coluna' }).click()
    await expect(
      table.getByRole('columnheader', { name: 'Ajustes' })
    ).toBeVisible()
    await expect(
      table.getByRole('row').nth(1).getByRole('rowheader')
    ).toHaveText(user.name)

    await page.getByRole('button', { name: 'Fechar período' }).click()
    await page
      .getByRole('alertdialog', { name: 'Fechar período?' })
      .getByRole('button', { name: 'Fechar' })
      .click()
    await expect(page.getByText('Período fechado.')).toBeVisible()
    await expect(page.getByText('Período fechado com sucesso!')).toBeVisible()
    await expect(await findCell(table, row, 'Saldo')).toHaveText('01:30')
    await expect(
      row.getByRole('button', { name: `Ações de ${user.name}` })
    ).toBeHidden()

    await page.getByRole('combobox', { name: 'Funcionário do extrato' }).click()
    await page.getByRole('option', { name: user.name, exact: true }).click()
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Extrato do banco' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(
      new RegExp(
        String.raw`^extrato-do-banco-de-horas_.+_${PERIOD.inicio}_${PERIOD.fim}\.pdf$`
      )
    )
    const content = await readFile((await download.path())!)
    expect(content.subarray(0, 5).toString()).toBe('%PDF-')

    await page.getByRole('button', { name: 'Reabrir período' }).click()
    await page
      .getByRole('alertdialog', { name: 'Reabrir período?' })
      .getByRole('button', { name: 'Reabrir' })
      .click()
    await expect(
      page.getByRole('button', { name: 'Fechar período' })
    ).toBeVisible()
    await expect(
      row.getByRole('button', { name: `Ações de ${user.name}` })
    ).toBeVisible()
  })

  test('Starts the bank on a date and discards the start', async ({ page }) => {
    // Today, so the first period after the start has no mocked punches to calculate
    const today = wallClockNow()
    await page.goto(`/relatorio-de-horas?${new URLSearchParams(PERIOD)}`)

    await page.getByRole('button', { name: 'Iniciar o banco de horas' }).click()
    const dialog = page.getByRole('dialog', {
      name: 'Iniciar o banco de horas'
    })
    await dialog
      .getByLabel('Início do banco de horas')
      .fill(today.format('YYYY-MM-DD'))
    await dialog.getByRole('button', { name: 'Iniciar' }).click()
    await expect(dialog).toBeHidden()
    await expect(
      page.getByText('Banco de horas iniciado com sucesso!')
    ).toBeVisible()
    await expect(
      page.getByText(
        `Banco de horas iniciado em ${today.format('DD/MM/YYYY')}.`
      )
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Iniciar o banco de horas' })
    ).toBeHidden()

    await page.getByRole('button', { name: 'Descartar o início' }).click()
    await page
      .getByRole('alertdialog', {
        name: 'Descartar o início do banco de horas?'
      })
      .getByRole('button', { name: 'Descartar' })
      .click()
    await expect(
      page.getByRole('button', { name: 'Iniciar o banco de horas' })
    ).toBeVisible()
  })
})
