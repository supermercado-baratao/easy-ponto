import { expect, type Locator, type Page, test } from '@playwright/test'

const openVersion = async (page: Page, startDate: string): Promise<Locator> => {
  await page
    .getByRole('button', { name: `Editar a versão de ${startDate}` })
    .click()
  return page.getByRole('dialog', { name: 'Editar versão' })
}

const removeVersion = async (page: Page, startDate: string): Promise<void> => {
  const row = page.getByRole('row').filter({ hasText: startDate })
  await row
    .getByRole('button', { name: `Remover a versão de ${startDate}` })
    .click()
  await page
    .getByRole('alertdialog', { name: 'Remover versão?' })
    .getByRole('button', { name: 'Remover' })
    .click()
  await expect(row).toHaveCount(0)
}

test.describe('Settings', () => {
  test('Keeps the typed company data and focuses the invalid field after a validation error', async ({
    page
  }) => {
    await page.goto('/configuracoes/empresa')
    const form = page.locator('#company-form')

    await form.getByLabel('Nome*').fill('Supermercado Teste')
    await form.getByLabel('CPF do Responsável*').fill('123')
    await page.getByRole('button', { name: 'Salvar dados' }).click()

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
    await page.goto('/configuracoes/relogio')
    const form = page.locator('#device-form')

    await form.getByLabel('Endereço IPV4').fill('999.0.0.1')
    await form.getByLabel('Login').fill('operador')
    await form.getByLabel('Senha').fill('segredo')
    await page.getByRole('button', { name: 'Salvar conexão' }).click()

    const ip = form.getByLabel('Endereço IPV4')
    await expect(ip).toHaveAttribute('aria-invalid', 'true')
    await expect(ip).toBeFocused()
    await expect(ip).toHaveValue('999.0.0.1')
    await expect(form.getByLabel('Login')).toHaveValue('operador')
    await expect(form.getByLabel('Senha')).toHaveValue('')
  })

  test('Shows the model of the saved device', async ({ page }) => {
    await page.goto('/configuracoes/relogio')

    await expect(
      page.locator('#device-form').getByRole('combobox', {
        name: 'Modelo do relógio'
      })
    ).toContainText('Control iD iDClass')
  })

  test('Saves the start date of the synchronization', async ({ page }) => {
    await page.goto('/configuracoes/relogio')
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
    await page.goto('/configuracoes/relogio')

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
    await page.goto('/configuracoes/importacao')
    const fileChooser = page.waitForEvent('filechooser')

    await page.getByRole('button', { name: 'Importar relatório' }).focus()
    await page.keyboard.press('Enter')

    await fileChooser
  })

  test('Keeps the typed journey rules and focuses the invalid field after a validation error', async ({
    page
  }) => {
    await page.goto('/configuracoes/regras-da-jornada')
    const form = page.locator('#journey-rules-form')

    await form.getByLabel('Tolerância por batida (minutos)').fill('10')
    await form.getByLabel('Tolerância por dia (minutos)').fill('5')
    await form.getByRole('button', { name: 'Salvar regras' }).click()

    const daily = form.getByLabel('Tolerância por dia (minutos)')
    await expect(daily).toHaveAttribute('aria-invalid', 'true')
    await expect(daily).toBeFocused()
    await expect(daily).toHaveValue('5')
    await expect(
      form.getByLabel('Tolerância por batida (minutos)')
    ).toHaveValue('10')
  })

  test('Warns of a tolerance past the CLT', async ({ page }) => {
    await page.goto('/configuracoes/regras-da-jornada')
    const rules = page.locator('#journey-rules-form')
    const warning = rules.getByText('A tolerância passa do limite da CLT')

    await rules.getByLabel('Tolerância por batida (minutos)').fill('5')
    await rules.getByLabel('Tolerância por dia (minutos)').fill('11')
    await expect(warning).toBeVisible()
    await rules.getByLabel('Tolerância por dia (minutos)').fill('10')
    await expect(warning).toBeHidden()
  })

  test('Opens the warnings of the journey rules when one of them is refused', async ({
    page
  }) => {
    await page.goto('/configuracoes/regras-da-jornada')
    const rules = page.locator('#journey-rules-form')
    const trigger = rules.getByRole('button', {
      name: /^Avisos das escalas e das batidas/
    })

    await trigger.click()
    await rules.getByLabel('Intervalo fora do horário (minutos)').fill('0')
    await trigger.click()
    await rules.getByRole('button', { name: 'Salvar regras' }).click()

    const breakShift = rules.getByLabel('Intervalo fora do horário (minutos)')
    await expect(breakShift).toBeFocused()
    await expect(breakShift).toHaveAttribute('aria-invalid', 'true')
  })

  test('Warns of a holiday band below 100%', async ({ page }) => {
    await page.goto('/configuracoes/adicionais')
    await page
      .getByRole('button', { name: /^(Editar|Definir) adicionais$/ })
      .click()
    const holiday = page
      .getByRole('dialog')
      .getByRole('group', { name: 'Feriado' })
    const warning = holiday.getByText(
      'Abaixo de 100% só com outra folga no lugar do feriado'
    )

    await holiday
      .getByLabel('Adicional de todas as horas extras (%)')
      .fill('50')
    await expect(warning).toBeVisible()
    await holiday
      .getByLabel('Adicional de todas as horas extras (%)')
      .fill('100')
    await expect(warning).toBeHidden()
  })

  test('Saves the overtime bands of a day kind', async ({ page }) => {
    await page.goto('/configuracoes/adicionais')
    await page
      .getByRole('button', { name: /^(Editar|Definir) adicionais$/ })
      .click()
    const sheet = page.getByRole('dialog')
    const workday = sheet.getByRole('group', { name: 'Dia útil' })

    await workday
      .getByRole('button', { name: 'Adicionar faixa (Dia útil)' })
      .click()
    await workday
      .getByLabel('1ª faixa: até quantas horas extras no dia')
      .fill('02:00')
    await workday.getByLabel('Adicional da 1ª faixa (%)').fill('50')
    await workday.getByLabel('Adicional das demais horas (%)').fill('100')
    await sheet.getByRole('button', { name: 'Salvar adicionais' }).click()
    await expect(page.getByText('Adicionais salvos com sucesso!')).toBeVisible()
    await expect(sheet).toBeHidden()

    await page.reload()
    const summary = page.getByRole('region', {
      name: 'Adicionais por tipo de dia'
    })
    await expect(summary).toContainText('Até 02:00: 50%')
    await expect(summary).toContainText('Demais horas: 100%')
  })

  test('Saves the rest mode, the overtime destination and the bank basis and deadline of a regime version, keeping them after a validation error', async ({
    page
  }) => {
    await page.goto('/configuracoes/regime')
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
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()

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
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const row = page.getByRole('row').filter({ hasText: '01/01/2030' })
    await expect(row).toContainText(
      'Paga 100%, o resto no banco · 50% vale 1,5'
    )
    await expect(row).toContainText('Acordo individual escrito · 6 meses')
    await expect(row).toContainText('por semana, na média do mês')

    await removeVersion(page, '01/01/2030')
  })

  test('Asks for the fallback of the rest treatment of an absence', async ({
    page
  }) => {
    await page.goto('/configuracoes/regime')
    await page.getByRole('button', { name: 'Nova versão' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nova versão' })

    await sheet.getByLabel('Vigente a partir de').fill('2031-01-01')
    await sheet.getByRole('combobox', { name: 'Falta injustificada' }).click()
    await page
      .getByRole('option', {
        name: 'Usar uma folga do mês ainda não concedida'
      })
      .click()
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()
    await expect(
      sheet.getByText('Selecione o tratamento quando não houver folga a usar')
    ).toBeVisible()

    await sheet
      .getByRole('combobox', { name: 'Quando não houver folga a usar' })
      .click()
    await page.getByRole('option', { name: 'Descontar do salário' }).click()
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const version = await openVersion(page, '01/01/2031')
    await expect(
      version.getByRole('combobox', { name: 'Quando não houver folga a usar' })
    ).toHaveText(/Descontar do salário/)
    await page.keyboard.press('Escape')

    await removeVersion(page, '01/01/2031')
  })

  test('Asks for the duration of the day off credited for a worked holiday', async ({
    page
  }) => {
    await page.goto('/configuracoes/regime')
    await page.getByRole('button', { name: 'Nova versão' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nova versão' })

    await sheet.getByLabel('Vigente a partir de').fill('2032-01-01')
    await sheet.getByRole('combobox', { name: 'Feriado trabalhado' }).click()
    await page
      .getByRole('option', { name: 'Crédito de uma folga no banco de horas' })
      .click()
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()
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
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const version = await openVersion(page, '01/01/2032')
    await expect(version.getByLabel('Duração fixa')).toHaveValue('07:20')
    await expect(
      version.getByLabel('Limite de horas no feriado (opcional)')
    ).toHaveValue('05:00')
    await page.keyboard.press('Escape')

    await removeVersion(page, '01/01/2032')
  })

  test('Saves the night work period of a regime version', async ({ page }) => {
    await page.goto('/configuracoes/regime')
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
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()
    await expect(
      sheet.getByText('Informe um percentual inteiro entre 1 e 200')
    ).toBeVisible()

    await sheet.getByLabel('Adicional (%)').fill('25')
    await sheet.getByLabel('Início', { exact: true }).fill('21:00')
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const version = await openVersion(page, '01/01/2033')
    await expect(version.getByLabel('Início', { exact: true })).toHaveValue(
      '21:00'
    )
    await expect(version.getByLabel('Adicional (%)')).toHaveValue('25')
    await page.keyboard.press('Escape')

    await removeVersion(page, '01/01/2033')
  })

  test('Saves the basis of the records by exception of a regime version', async ({
    page
  }) => {
    await page.goto('/configuracoes/regime')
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
    await sheet.getByRole('button', { name: 'Salvar versão' }).click()
    await expect(page.getByText('Versão salva com sucesso!')).toBeVisible()

    const version = await openVersion(page, '01/01/2034')
    await expect(
      version.getByRole('combobox', { name: 'Registro de ponto por exceção' })
    ).toHaveText(/Acordo individual escrito/)
    await page.keyboard.press('Escape')

    await removeVersion(page, '01/01/2034')
  })
})
