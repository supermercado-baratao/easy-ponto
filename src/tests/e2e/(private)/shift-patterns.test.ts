import { expect, test } from '@playwright/test'

import { deviceUsers } from '@/tests/_mocks/device-users'
import { openDisclosures } from '@/tests/_utils/e2e-disclosures'
import { whileEmployeesRefreshIsHeld } from '@/tests/_utils/held-refresh'

test.describe('Shift patterns', () => {
  test('Creates a pattern from a template, adds a version and removes them', async ({
    page
  }) => {
    await page.goto('/escalas')

    await page.getByRole('button', { name: 'Cadastrar escala' }).click()
    const createSheet = page.getByRole('dialog', { name: 'Cadastrar escala' })
    await expect(createSheet).toBeVisible()
    await openDisclosures(createSheet)
    await createSheet.getByLabel('Nome').fill('Revezamento noturno')
    await createSheet.getByRole('combobox', { name: 'Modelo' }).click()
    await page.getByRole('option', { name: '12x36' }).click()
    await expect(createSheet.getByLabel('Dias do ciclo')).toHaveValue('2')
    await expect(createSheet.getByLabel('Dia 1 – Entrada 1')).toHaveValue(
      '07:00'
    )
    await expect(createSheet.getByLabel('Dia 2 – Entrada 1')).toHaveValue('')
    await createSheet.getByLabel('Dia 1 – Entrada 1').fill('19:00')
    await createSheet.getByLabel('Dia 1 – Saída 1').fill('07:00')
    await createSheet.getByLabel('Dias do ciclo').fill('')
    await expect(createSheet.getByLabel('Dia 1 – Entrada 1')).toBeHidden()
    await createSheet.getByLabel('Dias do ciclo').fill('2')
    await expect(createSheet.getByLabel('Dia 1 – Entrada 1')).toHaveValue(
      '19:00'
    )
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(createSheet).toBeHidden()
    await expect(page.getByText('Escala salva com sucesso!')).toBeVisible()

    const section = page.getByRole('region', { name: 'Revezamento noturno' })
    await expect(section).toBeVisible()
    await openDisclosures(section)
    await expect(
      section.getByText('Ciclo de 2 dias: 1 de trabalho e 1 de folga')
    ).toBeVisible()
    await openDisclosures(section)
    const table = section.getByRole('table')
    await expect(
      table.getByRole('row', { name: /Dia 1/ }).locator('th, td')
    ).toHaveText([
      'Dia 1',
      '19:00',
      '07:00+1 do dia seguinte',
      '—',
      '—',
      '12:00'
    ])
    await expect(
      table.getByRole('row', { name: /Dia 2/ }).locator('th, td')
    ).toHaveText(['Dia 2', 'Folga'])

    await section
      .getByRole('button', { name: 'Nova versão de Revezamento noturno' })
      .click()
    const versionSheet = page.getByRole('dialog', { name: 'Nova versão' })
    await expect(versionSheet).toBeVisible()
    await openDisclosures(versionSheet)
    await expect(versionSheet.getByLabel('Dia 1 – Saída 1')).toHaveValue(
      '07:00'
    )
    const preAssignedBreak = versionSheet.getByRole('checkbox', {
      name: 'Intervalo pré-assinalado'
    })
    await expect(preAssignedBreak).not.toBeChecked()
    await preAssignedBreak.click()
    await expect(
      versionSheet.getByRole('combobox', { name: 'Modelo' })
    ).toHaveCount(0)
    await versionSheet.getByLabel('Dias do ciclo').fill('7')
    for (const day of [1, 2, 3, 4, 5, 6]) {
      for (const [field, value] of [
        ['Entrada 1', '08:00'],
        ['Saída 1', '12:00'],
        ['Entrada 2', '13:00'],
        ['Saída 2', '16:20']
      ]) {
        await versionSheet.getByLabel(`Dia ${day} – ${field}`).fill(value)
      }
    }
    await versionSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      versionSheet.getByText('Já existe uma versão com essa data')
    ).toBeVisible()
    await preAssignedBreak.click()
    await expect(preAssignedBreak).not.toBeChecked()
    await preAssignedBreak.click()
    await expect(preAssignedBreak).toBeChecked()
    await expect(versionSheet.getByLabel('Dias do ciclo')).toHaveValue('7')
    await expect(versionSheet.getByLabel('Dia 6 – Saída 2')).toHaveValue(
      '16:20'
    )

    await versionSheet.getByLabel('Início', { exact: true }).fill('2030-01-01')
    await versionSheet.getByLabel('Dia 1 – Saída 1').fill('07:00')
    await versionSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      versionSheet.getByText('A jornada do dia deve durar menos de 24 horas')
    ).toBeVisible()
    await expect(versionSheet.getByLabel('Dia 1 – Entrada 2')).toBeFocused()

    await versionSheet.getByLabel('Dia 1 – Saída 1').fill('12:00')
    await versionSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(versionSheet).toBeHidden()
    const futureVersion = section.getByRole('region', {
      name: 'A partir de 01/01/2030 · Futura'
    })
    await expect(
      futureVersion.getByText('Ciclo de 7 dias: 6 de trabalho e 1 de folga')
    ).toBeVisible()
    await expect(section.getByText('Intervalo pré-assinalado')).toHaveCount(1)
    await expect(
      futureVersion.getByText('Intervalo pré-assinalado')
    ).toBeVisible()
    await expect(
      section.getByRole('region', { name: /Em vigor$/ })
    ).toHaveCount(1)

    await futureVersion
      .getByRole('button', {
        name: 'Remover a versão de 01/01/2030 de Revezamento noturno'
      })
      .click()
    const versionDialog = page.getByRole('alertdialog', {
      name: 'Remover versão?'
    })
    await versionDialog.getByRole('button', { name: 'Remover' }).click()
    await expect(versionDialog).toBeHidden()
    await expect(page.getByText('Versão removida com sucesso!')).toBeVisible()
    await expect(
      section.getByRole('button', {
        name: 'Nova versão de Revezamento noturno'
      })
    ).toBeFocused()
    await expect(futureVersion).toHaveCount(0)
    await expect(
      section.getByRole('button', { name: /^Remover a versão de / })
    ).toHaveCount(0)

    await section
      .getByRole('button', { name: 'Remover Revezamento noturno' })
      .click()
    const dialog = page.getByRole('alertdialog', { name: 'Remover escala?' })
    await dialog.getByRole('button', { name: 'Remover' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Escala removida com sucesso!')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Cadastrar escala' })
    ).toBeFocused()
    await expect(
      page.getByRole('region', { name: 'Revezamento noturno' })
    ).toHaveCount(0)
  })

  test('Links an employee to a pattern, keeps the pattern while linked and unlinks', async ({
    page
  }) => {
    const { name } = deviceUsers[0]
    await page.goto('/escalas')
    await page.getByRole('button', { name: 'Cadastrar escala' }).click()
    const createSheet = page.getByRole('dialog', { name: 'Cadastrar escala' })
    await expect(createSheet).toBeVisible()
    await openDisclosures(createSheet)
    await createSheet.getByLabel('Nome').fill('Plantão 12x36')
    await createSheet.getByRole('combobox', { name: 'Modelo' }).click()
    await page.getByRole('option', { name: '12x36' }).click()
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(createSheet).toBeHidden()

    await page.goto('/funcionarios')
    const table = page.getByRole('table', { name: 'Funcionários' })
    await table.getByRole('button', { name: `Escalas de ${name}` }).click()
    const sheet = page.getByRole('dialog')
    await expect(
      sheet.getByText('Nenhuma escala vinculada a este funcionário')
    ).toBeVisible()
    await sheet.getByRole('button', { name: 'Vincular a uma escala' }).click()
    await expect(sheet.getByRole('combobox', { name: 'Escala' })).toBeFocused()
    await sheet.getByRole('combobox', { name: 'Escala' }).click()
    await page.getByRole('option', { name: 'Plantão 12x36' }).click()
    await sheet.getByLabel('Início', { exact: true }).fill('2020-01-06')
    await sheet
      .getByRole('combobox', { name: 'Dia do ciclo no início' })
      .click()
    await page.getByRole('option', { name: 'Dia 2: folga' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      page.getByText('Escala do funcionário salva com sucesso!')
    ).toBeVisible()
    const history = sheet.getByRole('list', { name: 'Histórico de escalas' })
    await expect(history.getByRole('listitem')).toHaveText([
      /Plantão 12x36\s*Desde 06\/01\/2020, a partir do dia 2 do ciclo/
    ])

    await sheet
      .getByRole('button', {
        name: 'Editar a escala Plantão 12x36 (Desde 06/01/2020)'
      })
      .click()
    await sheet.getByLabel('Fim (opcional)').fill('2020-01-01')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      sheet.getByText('O fim deve ser depois do início')
    ).toBeVisible()
    await expect(sheet.getByLabel('Fim (opcional)')).toBeFocused()
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await expect(
      sheet.getByRole('button', {
        name: 'Editar a escala Plantão 12x36 (Desde 06/01/2020)'
      })
    ).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(
      table.getByRole('row', { name: new RegExp(name) })
    ).toContainText('Plantão 12x36')

    await page.goto('/escalas')
    await page
      .getByRole('region', { name: 'Plantão 12x36' })
      .getByRole('button', { name: 'Remover Plantão 12x36' })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover escala?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(
      page.getByText('A escala Plantão 12x36 está vinculada a 1 funcionário.')
    ).toBeVisible()

    await page.goto('/funcionarios')
    await table.getByRole('button', { name: `Escalas de ${name}` }).click()
    await sheet
      .getByRole('button', {
        name: 'Remover a escala Plantão 12x36 (Desde 06/01/2020)'
      })
      .click()
    await whileEmployeesRefreshIsHeld(async () => {
      await page
        .getByRole('alertdialog', { name: 'Remover a escala do funcionário?' })
        .getByRole('button', { name: 'Remover' })
        .click()
      await expect(
        page.getByText('Escala removida do funcionário com sucesso!')
      ).toBeVisible()
      await expect(
        sheet.getByRole('button', { name: 'Vincular a uma escala' })
      ).toBeFocused()
      await expect(
        sheet.getByText('Nenhuma escala vinculada a este funcionário')
      ).toBeVisible()
    })

    await page.goto('/escalas')
    await page
      .getByRole('region', { name: 'Plantão 12x36' })
      .getByRole('button', { name: 'Remover Plantão 12x36' })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover escala?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(
      page.getByRole('region', { name: 'Plantão 12x36' })
    ).toHaveCount(0)
  })

  test('Links many employees to a weekly pattern, each with fixed days off of their own', async ({
    page
  }) => {
    const [first, second] = deviceUsers
    await page.goto('/escalas')
    await page.getByRole('button', { name: 'Cadastrar escala' }).click()
    const createSheet = page.getByRole('dialog', { name: 'Cadastrar escala' })
    await expect(createSheet).toBeVisible()
    await openDisclosures(createSheet)
    await createSheet.getByLabel('Nome').fill('Escala em lote')
    await createSheet.getByLabel('Início', { exact: true }).fill('2019-01-01')
    await createSheet.getByRole('combobox', { name: 'Modelo' }).click()
    await page.getByRole('option', { name: '5x2 (44 horas semanais)' }).click()
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(createSheet).toBeHidden()

    await page
      .getByRole('region', { name: 'Escala em lote' })
      .getByRole('button', { name: 'Vincular funcionários a Escala em lote' })
      .click()
    const sheet = page.getByRole('dialog', { name: 'Vincular funcionários' })
    await sheet.getByLabel('Início', { exact: true }).fill('2019-01-07')
    await sheet.getByLabel('Fim (opcional)').fill('2019-01-31')
    for (const { name } of [first, second]) {
      await sheet.getByRole('searchbox', { name: 'Nome' }).fill(name)
      await sheet.getByRole('button', { name: 'Filtrar' }).click()
      await sheet.getByRole('checkbox', { name, exact: true }).check()
    }
    const firstRow = sheet.getByRole('group', { name: first.name })
    await expect(firstRow.getByText('Folgas: sábado e domingo')).toBeVisible()
    const secondRow = sheet.getByRole('group', { name: second.name })
    await secondRow.getByRole('checkbox', { name: 'Quarta' }).check()
    await expect(
      secondRow.getByText('Folgas: quarta, sábado e domingo')
    ).toBeVisible()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()
    await expect(
      page.getByText('2 funcionários seguem a escala desde 07/01/2019!')
    ).toBeVisible()

    await page
      .getByRole('region', { name: 'Escala em lote' })
      .getByRole('button', { name: 'Vincular funcionários a Escala em lote' })
      .click()
    await sheet.getByLabel('Início', { exact: true }).fill('2019-01-07')
    await sheet.getByLabel('Fim (opcional)').fill('2019-01-31')
    await sheet.getByRole('searchbox', { name: 'Nome' }).fill(first.name)
    await sheet.getByRole('button', { name: 'Filtrar' }).click()
    await sheet.getByRole('checkbox', { name: first.name, exact: true }).check()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    const refusal = sheet.getByRole('alert')
    await expect(refusal).toContainText('Nenhum vínculo foi salvo')
    await expect(refusal).toContainText(`${first.name}: Em 07/01/2019,`)
    await expect(refusal).toBeFocused()
    await page.keyboard.press('Escape')
    await page
      .getByRole('alertdialog', { name: 'Descartar as alterações?' })
      .getByRole('button', { name: 'Descartar' })
      .click()
    await expect(sheet).toBeHidden()

    await page.goto('/funcionarios')
    await page
      .getByRole('table', { name: 'Funcionários' })
      .getByRole('button', { name: `Escalas de ${second.name}` })
      .click()
    await expect(
      page
        .getByRole('dialog')
        .getByRole('list', { name: 'Histórico de escalas' })
    ).toContainText(
      /Escala em lote\s*De 07\/01\/2019 a 31\/01\/2019, folga fixa: Qua/
    )
  })

  test('Creates a weekly pattern with a time for many days and a second week, duplicates it and links an employee from a week', async ({
    page
  }) => {
    const { name } = deviceUsers[2]
    await page.goto('/escalas')
    await page.getByRole('button', { name: 'Cadastrar escala' }).click()
    const createSheet = page.getByRole('dialog', { name: 'Cadastrar escala' })
    await expect(createSheet).toBeVisible()
    await openDisclosures(createSheet)
    await createSheet.getByLabel('Nome').fill('Sábado alternado')
    await createSheet.getByLabel('Limite diário desta escala').fill('08:48')
    await createSheet.getByLabel('Início', { exact: true }).fill('2018-01-01')
    const full = createSheet.getByRole('group', { name: /^Horário 1/ })
    await full.getByLabel('Horário 1 – Entrada 1').fill('08:00')
    await full.getByLabel('Horário 1 – Saída 1').fill('12:00')
    await full.getByLabel('Horário 1 – Entrada 2').fill('13:00')
    await full.getByLabel('Horário 1 – Saída 2').fill('17:00')
    for (const weekday of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex']) {
      await full.getByRole('checkbox', { name: weekday }).check()
    }
    await createSheet.getByRole('button', { name: 'Adicionar horário' }).click()
    const saturday = createSheet.getByRole('group', { name: /^Horário 2/ })
    await saturday.getByLabel('Horário 2 – Entrada 1').fill('08:00')
    await saturday.getByLabel('Horário 2 – Saída 1').fill('12:00')
    await saturday.getByRole('checkbox', { name: 'Sáb' }).check()
    const loads = createSheet.getByRole('table', { name: 'Carga de cada dia' })
    await expect(loads.getByRole('row', { name: /^A/ })).toContainText('44:00')

    await createSheet.getByRole('button', { name: 'Adicionar semana' }).click()
    await saturday
      .getByRole('group', { name: 'Semana B' })
      .getByRole('checkbox', { name: 'Sáb' })
      .uncheck()
    await expect(loads.getByRole('row', { name: /^B/ })).toContainText('40:00')
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(createSheet).toBeHidden()
    await expect(page.getByText('Limite diário de 08:48')).toBeVisible()

    const section = page.getByRole('region', {
      name: 'Sábado alternado',
      exact: true
    })
    await expect(section).toBeVisible()
    await openDisclosures(section)
    await expect(
      section.getByText('2 semanas: 11 de trabalho e 3 de folga')
    ).toBeVisible()
    await openDisclosures(section)
    const table = section.getByRole('table')
    await expect(
      table.getByRole('row', { name: /^Seg a Sex/ }).locator('th, td')
    ).toHaveText(['Seg a Sex', '08:00', '12:00', '13:00', '17:00', '08:00'])
    await expect(
      table.getByRole('row', { name: /^Sáb \(semana A\)/ }).locator('th, td')
    ).toHaveText(['Sáb (semana A)', '08:00', '12:00', '—', '—', '04:00'])
    await expect(
      section.getByText('Semana A: 44:00 · Semana B: 40:00')
    ).toBeVisible()

    await section
      .getByRole('button', { name: 'Duplicar Sábado alternado' })
      .click()
    const duplicateSheet = page.getByRole('dialog', {
      name: 'Duplicar escala'
    })
    await expect(duplicateSheet.getByLabel('Nome')).toHaveValue(
      'Sábado alternado (cópia)'
    )
    await duplicateSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(duplicateSheet).toBeHidden()
    await expect(
      page.getByRole('region', { name: 'Sábado alternado (cópia)' })
    ).toBeVisible()

    await page.goto('/funcionarios')
    await page
      .getByRole('table', { name: 'Funcionários' })
      .getByRole('button', { name: `Escalas de ${name}` })
      .click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('button', { name: 'Vincular a uma escala' }).click()
    await sheet.getByRole('combobox', { name: 'Escala' }).click()
    await page
      .getByRole('option', { name: 'Sábado alternado', exact: true })
      .click()
    // A Wednesday
    await sheet.getByLabel('Início', { exact: true }).fill('2018-01-03')
    await sheet.getByRole('combobox', { name: 'Semana no início' }).click()
    await page.getByRole('option', { name: 'Semana B' }).click()
    await sheet.getByRole('checkbox', { name: 'Segunda' }).check()
    await sheet.getByLabel('Fim (opcional)').fill('2018-01-31')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      page.getByText('Escala do funcionário salva com sucesso!')
    ).toBeVisible()
    await expect(
      sheet.getByRole('list', { name: 'Histórico de escalas' })
    ).toContainText(
      /Sábado alternado\s*De 03\/01\/2018 a 31\/01\/2018, começando na semana B, folga fixa: Seg/
    )

    await sheet.getByRole('button', { name: 'Vincular a uma escala' }).click()
    const popupPromise = page.waitForEvent('popup')
    await sheet
      .getByRole('link', { name: 'Cadastrar escala (abre em outra aba)' })
      .click()
    const popup = await popupPromise
    await expect(popup).toHaveURL(/\/escalas\?cadastrar$/)
    await expect(
      popup.getByRole('dialog', { name: 'Cadastrar escala' })
    ).toBeVisible()
    await popup.close()
  })

  test('Creates a pattern with a month period and a monthly rotation, links two employees in each stage and swaps them', async ({
    page
  }) => {
    const [first, second] = deviceUsers.slice(3, 5)
    await page.goto('/escalas')
    await page.getByRole('button', { name: 'Cadastrar escala' }).click()
    const createSheet = page.getByRole('dialog', { name: 'Cadastrar escala' })
    await expect(createSheet).toBeVisible()
    await openDisclosures(createSheet)
    await createSheet.getByLabel('Nome').fill('Período reduzido')
    await createSheet.getByLabel('Início', { exact: true }).fill('2020-01-01')
    const full = createSheet.getByRole('group', { name: /^Horário 1/ })
    await full.getByLabel('Horário 1 – Entrada 1').fill('07:00')
    await full.getByLabel('Horário 1 – Saída 1').fill('11:00')
    await full.getByLabel('Horário 1 – Entrada 2').fill('13:00')
    await full.getByLabel('Horário 1 – Saída 2').fill('17:00')
    await full.getByLabel('Horário 1 – Carga normal').fill('07:20')
    for (const weekday of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']) {
      await full.getByRole('checkbox', { name: weekday }).check()
    }

    await createSheet.getByRole('button', { name: 'Adicionar período' }).click()
    const period = createSheet.getByRole('group', { name: 'Período 1' })
    await period.getByLabel('Do dia').fill('11')
    await period.getByLabel('Até o dia').fill('26')
    await createSheet
      .getByRole('combobox', { name: 'Revezamento mensal' })
      .click()
    await page.getByRole('option', { name: '2 etapas, de A a B' }).click()

    await createSheet
      .getByRole('button', { name: 'Adicionar horário próprio' })
      .click()
    const reduced = createSheet.getByRole('group', {
      name: 'Horário próprio 1'
    })
    await expect(
      reduced.getByLabel('Horário próprio 1, Horário 1, Seg a Sáb – Entrada 1')
    ).toHaveValue('07:00')
    await reduced
      .getByLabel('Horário próprio 1, Horário 1, Seg a Sáb – Saída 2')
      .fill('16:20')
    await createSheet
      .getByRole('button', { name: 'Adicionar horário próprio' })
      .click()
    const stageB = createSheet.getByRole('group', { name: 'Horário próprio 2' })
    await stageB.getByRole('combobox', { name: 'Etapa' }).click()
    await page.getByRole('option', { name: 'Etapa B' }).click()
    for (const [field, value] of [
      ['Entrada 1', '09:40'],
      ['Saída 1', '13:00'],
      ['Entrada 2', '15:00'],
      ['Saída 2', '19:00']
    ]) {
      await stageB
        .getByLabel(`Horário próprio 2, Horário 1, Seg a Sáb – ${field}`)
        .fill(value)
    }
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(createSheet).toBeHidden()

    const section = page.getByRole('region', {
      name: 'Período reduzido',
      exact: true
    })
    await expect(section).toBeVisible()
    await openDisclosures(section)
    await expect(
      section.getByText('Revezamento mensal em 2 etapas')
    ).toBeVisible()
    await expect(
      section.getByText('Período 1: do dia 11 ao 26', { exact: true })
    ).toBeVisible()
    await expect(
      section
        .getByRole('table')
        .first()
        .getByRole('row', { name: /^Seg a Sáb/ })
    ).toContainText('07:20 + 00:40 de hora extra prevista')
    await expect(
      section.getByRole('heading', { name: 'Período 1, etapa B' })
    ).toBeVisible()

    await section
      .getByRole('button', {
        name: 'Vincular funcionários a Período reduzido'
      })
      .click()
    const linkSheet = page.getByRole('dialog', {
      name: 'Vincular funcionários'
    })
    await linkSheet.getByLabel('Início', { exact: true }).fill('2020-01-06')
    for (const { name } of [first, second]) {
      await linkSheet.getByRole('searchbox', { name: 'Nome' }).fill(name)
      await linkSheet.getByRole('button', { name: 'Filtrar' }).click()
      await linkSheet.getByRole('checkbox', { name, exact: true }).check()
    }
    await linkSheet
      .getByRole('group', { name: second.name })
      .getByRole('combobox', { name: 'Etapa no início' })
      .click()
    await page.getByRole('option', { name: 'Etapa B' }).click()
    await linkSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(linkSheet).toBeHidden()

    const rotation = section.getByRole('region', { name: 'Revezamento mensal' })
    for (const { name } of [first, second]) {
      await expect(rotation.getByText(name).first()).toBeVisible()
    }
    await expect(rotation.getByText('Sem ninguém nesta etapa')).toHaveCount(0)

    await rotation
      .getByRole('button', {
        name: 'Trocar etapas de dois funcionários de Período reduzido'
      })
      .click()
    const swapSheet = page.getByRole('dialog', { name: 'Trocar etapas' })
    await swapSheet.getByRole('combobox', { name: 'Funcionário' }).click()
    await page.getByRole('option', { name: `${first.name} (etapa` }).click()
    await swapSheet.getByRole('combobox', { name: 'Troca com' }).click()
    await page.getByRole('option', { name: `${second.name} (etapa` }).click()
    await swapSheet.getByRole('button', { name: 'Trocar' }).click()
    await expect(page.getByText('Etapas trocadas com sucesso!')).toBeVisible()
    await expect(swapSheet).toBeHidden()

    await page.goto('/funcionarios')
    await page
      .getByRole('table', { name: 'Funcionários' })
      .getByRole('button', { name: `Escalas de ${first.name}` })
      .click()
    const marks = page
      .getByRole('dialog')
      .getByRole('list', { name: /^Mudanças de etapa de Período reduzido/ })
    await expect(marks.getByRole('listitem')).toHaveCount(1)
    await marks.getByRole('button', { name: /^Remover a etapa/ }).click()
    await whileEmployeesRefreshIsHeld(async () => {
      await page
        .getByRole('alertdialog', { name: 'Remover a mudança de etapa?' })
        .getByRole('button', { name: 'Remover' })
        .click()
      await expect(page.getByText('Etapa removida com sucesso!')).toBeVisible()
      await expect(marks).toBeHidden()
      await expect(
        page.getByRole('dialog').getByLabel('A partir de')
      ).toBeFocused()

      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
      await page
        .getByRole('button', { name: `Escalas de ${first.name}` })
        .click()
      await expect(
        page.getByRole('dialog').getByLabel('A partir de')
      ).toBeVisible()
      await expect(marks).toBeHidden()
    })
  })
})
