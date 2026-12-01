import { expect, test } from '@playwright/test'

test.describe('Punch reasons', () => {
  test('Adds, edits and removes a reason', async ({ page }) => {
    await page.goto('/motivos-de-batida')
    const table = page.getByRole('table', { name: 'Motivos de batida' })
    await expect(
      table.getByRole('rowheader', { name: /^Batida duplicada/ })
    ).toBeVisible()
    await expect(
      table
        .getByRole('row', { name: /^Horário corrigido/ })
        .getByRole('cell', { name: 'Incluir e desconsiderar' })
    ).toBeVisible()

    await page.getByRole('button', { name: 'Cadastrar motivo' }).click()
    const sheet = page.getByRole('dialog', { name: 'Cadastrar motivo' })
    await sheet.getByLabel('Nome').fill('esquecimento')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      sheet.getByText('Já existe um motivo com esse nome')
    ).toBeVisible()
    await expect(sheet.getByLabel('Nome')).toBeFocused()

    await sheet.getByLabel('Nome').fill('Consulta médica')
    await sheet.getByRole('checkbox', { name: 'Incluir batida' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet.getByText('Marque ao menos um uso')).toBeVisible()

    await sheet.getByRole('checkbox', { name: 'Desconsiderar batida' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()
    await expect(
      table
        .getByRole('row', { name: /^Consulta médica/ })
        .getByRole('cell', { name: 'Desconsiderar', exact: true })
    ).toBeVisible()

    await page.getByRole('button', { name: 'Editar Consulta médica' }).click()
    const editSheet = page.getByRole('dialog', { name: 'Editar motivo' })
    await editSheet.getByLabel('Nome').fill('Consulta com o médico')
    await editSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(editSheet).toBeHidden()

    await page
      .getByRole('button', { name: 'Remover Consulta com o médico' })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover motivo?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(page.getByText('Motivo removido com sucesso!')).toBeVisible()
    await expect(
      table.getByRole('rowheader', { name: /^Consulta com o médico/ })
    ).toHaveCount(0)
  })
})
