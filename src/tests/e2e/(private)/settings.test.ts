import { expect, test } from '@playwright/test'

test.describe('Settings', () => {
  test('Keeps the typed company data and focuses the invalid field after a validation error', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    const form = page.locator('#company-form')
    const card = page.locator('[data-slot="card"]').filter({ has: form })

    await form.getByLabel('Nome*').fill('Supermercado Teste')
    await form.getByLabel('CPF do Responsável*').fill('123')
    await card.getByRole('button', { name: 'Salvar' }).click()

    const cpf = form.getByLabel('CPF do Responsável*')
    await expect(cpf).toHaveAccessibleDescription('CPF inválido')
    await expect(cpf).toHaveAttribute('aria-invalid', 'true')
    await expect(cpf).toBeFocused()
    await expect(cpf).toHaveValue('123')
    await expect(form.getByLabel('Nome*')).toHaveValue('Supermercado Teste')
  })

  test('Keeps the typed device data, except the password, and focuses the invalid field after a validation error', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    const form = page.locator('#device-form')
    const card = page.locator('[data-slot="card"]').filter({ has: form })

    await form.getByLabel('Endereço IPV4').fill('999.0.0.1')
    await form.getByLabel('Login').fill('operador')
    await form.getByLabel('Senha').fill('segredo')
    await card.getByRole('button', { name: 'Salvar' }).click()

    const ip = form.getByLabel('Endereço IPV4')
    await expect(ip).toHaveAttribute('aria-invalid', 'true')
    await expect(ip).toBeFocused()
    await expect(ip).toHaveValue('999.0.0.1')
    await expect(form.getByLabel('Login')).toHaveValue('operador')
    await expect(form.getByLabel('Senha')).toHaveValue('')
  })

  test('Shows the model of the saved device', async ({ page }) => {
    await page.goto('/configuracoes')

    await expect(
      page.locator('#device-form').getByRole('combobox', {
        name: 'Modelo do relógio'
      })
    ).toContainText('Control iD iDClass')
  })

  test('Saves the start date of the synchronization', async ({ page }) => {
    await page.goto('/configuracoes')
    const startDate = page.getByLabel('Sincronizar a partir de')

    await startDate.fill('2026-01-05')
    await page.getByRole('button', { name: 'Salvar data' }).click()

    await expect(
      page.getByText('Data de início salva com sucesso!')
    ).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('Sincronizar a partir de')).toHaveValue(
      '2026-01-05'
    )
  })

  test('Shows the token of the synchronization agent once', async ({
    page
  }) => {
    await page.goto('/configuracoes')

    await page.getByRole('button', { name: 'Gerar token' }).click()
    const dialog = page.getByRole('alertdialog')
    await dialog.getByRole('button', { name: 'Gerar' }).click()

    await expect(dialog.getByRole('textbox', { name: 'Token' })).toHaveValue(
      /^ep_/
    )
    await dialog.getByRole('button', { name: 'Fechar' }).click()
    await expect(
      page.getByRole('button', { name: 'Gerar novo token' })
    ).toBeVisible()
    await expect(page.getByText(/^Gerado em /)).toBeVisible()
  })

  test('Opens the file picker of the import from the keyboard', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    const fileChooser = page.waitForEvent('filechooser')

    await page.getByRole('button', { name: 'Importar Arquivo' }).focus()
    await page.keyboard.press('Enter')

    await fileChooser
  })

  test('Keeps the typed journey rules and focuses the invalid field after a validation error', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    const form = page.locator('#journey-rules-form')
    const card = page.locator('[data-slot="card"]').filter({ has: form })

    await form.getByLabel('Tolerância por batida (minutos)').fill('10')
    await form.getByLabel('Tolerância por dia (minutos)').fill('5')
    await card.getByRole('button', { name: 'Salvar' }).click()

    const daily = form.getByLabel('Tolerância por dia (minutos)')
    await expect(daily).toHaveAttribute('aria-invalid', 'true')
    await expect(daily).toBeFocused()
    await expect(daily).toHaveValue('5')
    await expect(
      form.getByLabel('Tolerância por batida (minutos)')
    ).toHaveValue('10')
  })

  test('Warns of a tolerance past the CLT and of a holiday band below 100%', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    const rules = page.locator('#journey-rules-form')
    const holiday = page
      .locator('#overtime-bands-form')
      .getByRole('group', { name: 'Feriado' })
    const toleranceWarning = rules.getByText(
      'A tolerância passa do limite da CLT'
    )
    const holidayWarning = holiday.getByText(
      'O adicional do feriado está abaixo de 100%'
    )

    await rules.getByLabel('Tolerância por batida (minutos)').fill('5')
    await rules.getByLabel('Tolerância por dia (minutos)').fill('11')
    await expect(toleranceWarning).toBeVisible()
    await rules.getByLabel('Tolerância por dia (minutos)').fill('10')
    await expect(toleranceWarning).toBeHidden()

    await holiday
      .getByLabel('Adicional de todas as horas extras (%)')
      .fill('50')
    await expect(holidayWarning).toBeVisible()
    await holiday
      .getByLabel('Adicional de todas as horas extras (%)')
      .fill('100')
    await expect(holidayWarning).toBeHidden()
  })

  test('Saves the overtime bands of a day kind', async ({ page }) => {
    await page.goto('/configuracoes')
    const form = page.locator('#overtime-bands-form')
    const card = page.locator('[data-slot="card"]').filter({ has: form })
    const workday = form.getByRole('group', { name: 'Dia útil' })

    await workday
      .getByRole('button', { name: 'Adicionar faixa (Dia útil)' })
      .click()
    await workday
      .getByLabel('1ª faixa: até quantas horas extras no dia')
      .fill('02:00')
    await workday.getByLabel('Adicional da 1ª faixa (%)').fill('50')
    await workday.getByLabel('Adicional das demais horas (%)').fill('100')
    await card.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Adicionais salvos com sucesso!')).toBeVisible()

    await page.reload()
    await expect(
      workday.getByLabel('1ª faixa: até quantas horas extras no dia')
    ).toHaveValue('02:00')
    await expect(workday.getByLabel('Adicional da 1ª faixa (%)')).toHaveValue(
      '50'
    )
    await expect(
      workday.getByLabel('Adicional das demais horas (%)')
    ).toHaveValue('100')
  })

  test('Saves the rest mode, the overtime destination and the bank basis and deadline of a regime version, keeping them after a validation error', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    await page.getByRole('button', { name: 'Nova versão' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nova versão' })

    await sheet.getByLabel('Vigente a partir de').fill('2030-01-01')
    await sheet
      .getByRole('combobox', { name: 'Contar os descansos por' })
      .click()
    await page
      .getByRole('option', { name: 'Média do mês (regime compensatório)' })
      .click()
    await sheet.getByRole('combobox', { name: 'Destino da hora extra' }).click()
    await page
      .getByRole('option', {
        name: 'Pagamento dos adicionais escolhidos, o resto no banco'
      })
      .click()
    const paid = sheet.getByRole('checkbox', { name: 'Pagar a extra 100%' })
    await paid.click()
    await sheet.getByRole('textbox', { name: 'Extra 50%' }).fill('0,5')
    await sheet
      .getByRole('combobox', { name: 'Base do banco de horas' })
      .click()
    await page
      .getByRole('option', {
        name: 'Acordo individual escrito, até 6 meses (CLT, art. 59, § 5º)'
      })
      .click()
    await sheet
      .getByRole('combobox', { name: 'Prazo do banco de horas' })
      .click()
    await page.getByRole('option', { name: 'Um número de meses' }).click()
    await sheet.getByLabel('Meses').fill('6')
    await sheet.getByRole('button', { name: 'Salvar' }).click()

    await expect(
      sheet.getByText(
        'Informe a proporção da hora extra de 50% entre 1 e 5, por exemplo 1,5'
      )
    ).toBeVisible()
    await expect(sheet.getByRole('textbox', { name: 'Extra 50%' })).toHaveValue(
      '0,5'
    )
    await expect(paid).toBeChecked()
    await paid.click()
    await expect(paid).not.toBeChecked()
    await paid.click()
    await expect(paid).toBeChecked()
    await expect(sheet.getByLabel('Meses')).toHaveValue('6')
    await expect(
      sheet.getByRole('combobox', { name: 'Base do banco de horas' })
    ).toHaveText(/Acordo individual escrito/)

    await sheet.getByRole('textbox', { name: 'Extra 50%' }).fill('1,5')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const row = page.getByRole('row').filter({ hasText: '01/01/2030' })
    await expect(row).toContainText(
      'Paga 100%, o resto no banco · 50% vale 1,5'
    )
    await expect(row).toContainText('Acordo individual escrito · 6 meses')
    await expect(row).toContainText('por semana, na média do mês')

    await row
      .getByRole('button', { name: 'Remover a versão de 01/01/2030' })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover versão?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(row).toHaveCount(0)
  })

  test('Asks for the fallback of the rest treatment of an absence', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    await page.getByRole('button', { name: 'Nova versão' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nova versão' })

    await sheet.getByLabel('Vigente a partir de').fill('2031-01-01')
    await sheet.getByRole('combobox', { name: 'Falta injustificada' }).click()
    await page
      .getByRole('option', {
        name: 'Usar uma folga do mês ainda não concedida'
      })
      .click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      sheet.getByText('Selecione o tratamento quando não houver folga a usar')
    ).toBeVisible()

    await sheet
      .getByRole('combobox', { name: 'Quando não houver folga a usar' })
      .click()
    await page.getByRole('option', { name: 'Descontar do salário' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const row = page.getByRole('row').filter({ hasText: '01/01/2031' })
    await expect(row).toContainText('Folga do mês, senão salário')

    await row
      .getByRole('button', { name: 'Remover a versão de 01/01/2031' })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover versão?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(row).toHaveCount(0)
  })

  test('Asks for the duration of the day off credited for a worked holiday', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    await page.getByRole('button', { name: 'Nova versão' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nova versão' })

    await sheet.getByLabel('Vigente a partir de').fill('2032-01-01')
    await sheet.getByRole('combobox', { name: 'Feriado trabalhado' }).click()
    await page
      .getByRole('option', { name: 'Crédito de uma folga no banco de horas' })
      .click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      sheet.getByText('Selecione a duração da folga creditada')
    ).toBeVisible()

    await sheet
      .getByRole('combobox', { name: 'Duração da folga creditada' })
      .click()
    await page.getByRole('option', { name: 'Uma duração fixa' }).click()
    await sheet.getByLabel('Duração fixa').fill('07:20')
    await sheet
      .getByRole('combobox', { name: 'Base do banco de horas' })
      .click()
    await page
      .getByRole('option', { name: /Acordo individual, tácito ou escrito/ })
      .click()
    await sheet
      .getByLabel('Limite de horas no feriado (opcional)')
      .fill('05:00')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const row = page.getByRole('row').filter({ hasText: '01/01/2032' })
    await expect(row).toContainText('Folga de 07:20 · até 05:00')

    await row
      .getByRole('button', { name: 'Remover a versão de 01/01/2032' })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover versão?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(row).toHaveCount(0)
  })

  test('Saves the night work period of a regime version', async ({ page }) => {
    await page.goto('/configuracoes')
    await page.getByRole('button', { name: 'Nova versão' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nova versão' })

    await sheet.getByLabel('Vigente a partir de').fill('2033-01-01')
    await sheet
      .getByRole('checkbox', { name: 'Calcular o trabalho noturno' })
      .click()
    await sheet
      .getByRole('checkbox', { name: 'Contar a hora noturna como 52min30s' })
      .click()
    await sheet.getByLabel('Adicional (%)').fill('0')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      sheet.getByText('Informe um percentual inteiro entre 1 e 200')
    ).toBeVisible()

    await sheet.getByLabel('Adicional (%)').fill('25')
    await sheet.getByLabel('Início', { exact: true }).fill('21:00')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const row = page.getByRole('row').filter({ hasText: '01/01/2033' })
    await expect(row).toContainText('21:00 às 05:00 · 25% · com prorrogação')

    await row
      .getByRole('button', { name: 'Remover a versão de 01/01/2033' })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover versão?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(row).toHaveCount(0)
  })

  test('Saves the basis of the records by exception of a regime version', async ({
    page
  }) => {
    await page.goto('/configuracoes')
    await page.getByRole('button', { name: 'Nova versão' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nova versão' })
    const basis = sheet.getByRole('combobox', {
      name: 'Registro de ponto por exceção'
    })
    await expect(basis).toContainText('Desligado')

    await sheet.getByLabel('Vigente a partir de').fill('2034-01-01')
    await basis.click()
    await page
      .getByRole('option', { name: 'Acordo individual escrito', exact: true })
      .click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const row = page.getByRole('row').filter({ hasText: '01/01/2034' })
    await expect(
      row.getByRole('cell', { name: 'Acordo individual escrito', exact: true })
    ).toBeVisible()

    await row
      .getByRole('button', { name: 'Remover a versão de 01/01/2034' })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover versão?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(row).toHaveCount(0)
  })
})
