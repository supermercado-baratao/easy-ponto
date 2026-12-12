import { expect, test } from '@playwright/test'

const HOLIDAY_NAME = 'Feriado das atividades'

test.describe('Activities', () => {
  test('Lists the inclusion of a holiday with its fields', async ({ page }) => {
    await page.goto('/feriados?ano=2040')
    await page.getByRole('button', { name: 'Cadastrar feriado' }).click()
    const createSheet = page.getByRole('dialog', { name: 'Cadastrar feriado' })
    await createSheet.getByLabel('Data').fill('2040-06-10')
    await createSheet.getByLabel('Nome').fill(HOLIDAY_NAME)
    await createSheet.getByRole('combobox', { name: 'Abrangência' }).click()
    await page.getByRole('option', { name: 'Municipal' }).click()
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(createSheet).toBeHidden()

    await page.getByRole('link', { name: 'Atividades' }).click()
    await expect(page).toHaveURL('/atividades')
    await page.getByRole('combobox', { name: 'Tipo' }).click()
    await page.getByRole('option', { name: 'Feriado', exact: true }).click()
    await page.getByRole('button', { name: 'Filtrar' }).click()
    await expect(page).toHaveURL(/tipo=feriado/)

    const row = page.getByRole('row', { name: new RegExp(HOLIDAY_NAME) })
    await expect(row.locator('td').nth(2)).toHaveText('Inclusão')
    await expect(row.locator('td').nth(3)).toHaveText('Feriado')

    await row
      .getByRole('button', { name: `Detalhes de ${HOLIDAY_NAME}` })
      .click()
    const detail = page.getByRole('dialog', { name: 'Inclusão · Feriado' })
    const fields = detail.getByRole('table', { name: 'Campos' })
    await expect(fields.getByRole('columnheader')).toHaveText([
      'Campo',
      'Depois'
    ])
    await expect(
      fields.getByRole('row', { name: /Abrangência/ }).locator('td')
    ).toHaveText('Municipal')
    await expect(
      fields.getByRole('row', { name: /Data/ }).locator('td')
    ).toHaveText('10/06/2040')
  })
})
