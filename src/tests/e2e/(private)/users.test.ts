import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'
import * as xlsx from 'xlsx'

import type { User } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { whileEmployeesRefreshIsHeld } from '@/tests/_utils/held-refresh'
import orchestrator from '@/tests/orchestrator'

const { name } = deviceUsers.at(-1)!

test.describe('Users', () => {
  test('Asks for the limit of the contract and keeps it with the birth date and the inactive payroll position', async ({
    page
  }) => {
    const { name: partTimeName } = deviceUsers.at(-2)!
    await page.goto('/funcionarios')
    const table = page.getByRole('table', { name: 'Funcionários' })
    const editButton = table.getByRole('button', {
      name: `Editar ${partTimeName}`
    })
    await editButton.click()
    const sheet = page.getByRole('dialog', { name: 'Editar funcionário' })
    const variant = sheet.getByRole('combobox', { name: 'Limite do contrato' })
    const weeklyHours = sheet.getByLabel('Horas semanais do contrato')
    const payrollPositionActive = sheet.getByRole('checkbox', {
      name: 'Exerce o cargo na folha'
    })
    await expect(variant).toBeHidden()
    await expect(payrollPositionActive).toBeChecked()

    await sheet.getByRole('combobox', { name: 'Tipo de contrato' }).click()
    await page.getByRole('option', { name: 'Tempo parcial' }).click()
    await variant.click()
    await page
      .getByRole('option', { name: 'Até 26h semanais, com até 6h extras' })
      .click()
    await sheet.getByLabel('Data de nascimento').fill('1998-04-10')
    await payrollPositionActive.click()
    await weeklyHours.fill('28:00')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet.getByText('Informe no máximo 26:00')).toBeVisible()
    await expect(variant).toContainText('Até 26h semanais')
    await expect(payrollPositionActive).not.toBeChecked()

    await weeklyHours.fill('25:00')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()

    await editButton.click()
    await expect(variant).toContainText('Até 26h semanais')
    await expect(weeklyHours).toHaveValue('25:00')
    await expect(sheet.getByLabel('Data de nascimento')).toHaveValue(
      '1998-04-10'
    )
    await expect(payrollPositionActive).not.toBeChecked()
    await payrollPositionActive.click()
    await sheet.getByRole('combobox', { name: 'Tipo de contrato' }).click()
    await page.getByRole('option', { name: 'Integral' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()
  })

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
      /^DesligadoEm 31\/08\/2026 · Pedido de demissãoNo relógioRegistros guardados até \d{2}\/\d{2}\/2031$/,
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

  test('Warns of the personal data and downloads the spreadsheet of the filtered employees', async ({
    page
  }) => {
    const { name: listedName, pis } = deviceUsers[0]
    await page.goto(
      `/funcionarios?${new URLSearchParams({ nome: listedName })}`
    )
    const button = page.getByRole('button', { name: 'Baixar planilha' })
    const dialog = page.getByRole('alertdialog', {
      name: 'Baixar a planilha de funcionários?'
    })

    await button.click()
    await expect(dialog).toContainText('LGPD')
    await dialog.getByRole('button', { name: 'Cancelar' }).click()
    await expect(dialog).toBeHidden()

    await button.click()
    const downloadPromise = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Baixar planilha' }).click()
    const download = await downloadPromise
    await expect(dialog).toBeHidden()
    expect(download.suggestedFilename()).toBe(
      `funcionarios_${wallClockNow().format('YYYY-MM-DD')}.xlsx`
    )
    const workbook = xlsx.read(await readFile(await download.path()))
    const [header, ...rows] = xlsx.utils.sheet_to_json<string[]>(
      workbook.Sheets[workbook.SheetNames[0]],
      { header: 1 }
    )
    expect(rows).toHaveLength(1)
    expect(rows[0][header.indexOf('Nome')]).toBe(listedName)
    expect(rows[0][header.indexOf('PIS')]).toBe(pis)
  })
})

const today = wallClockNow()
const yesterday = today.subtract(1, 'day')

let user: User

test.describe('Employments', () => {
  test.beforeAll(async () => {
    const companyId = await orchestrator.findMockedCompanyId()
    const users = await userModel.findManyByCompanyId(companyId)
    user = users[14]
    // Saved without the termination, which the hours bank tests cover, so a start of the bank in another test
    // can't close the dismissal date
    await userModel.updateMany([
      {
        id: user.id,
        status: 'dismissed',
        admissionDate: dayjs('2025-02-03').toDate(),
        dismissalDate: yesterday.format('YYYY-MM-DD'),
        dismissalReason: 'resignation'
      }
    ])
  })

  // The other tests list every mocked employee as active
  test.afterAll(async () => {
    await userModel.updateMany([
      {
        id: user.id,
        status: user.status,
        admissionDate: user.admissionDate,
        dismissalDate: user.dismissalDate,
        dismissalReason: user.dismissalReason
      }
    ])
  })

  test('Readmits a dismissed employee, edits the previous contract and undoes the readmission', async ({
    page
  }) => {
    await page.goto(
      `/funcionarios?${new URLSearchParams({ situacao: 'todos', nome: user.name })}`
    )
    await page
      .getByRole('table', { name: 'Funcionários' })
      .getByRole('button', { name: `Vínculos de ${user.name}` })
      .click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByText('Nenhum vínculo anterior')).toBeVisible()

    await sheet.getByRole('button', { name: 'Readmitir' }).click()
    const readmission = sheet.getByLabel('Data da readmissão')
    await expect(readmission).toBeFocused()
    await readmission.fill(yesterday.format('YYYY-MM-DD'))
    await sheet.getByRole('button', { name: 'Readmitir' }).click()
    await expect(
      sheet.getByText(
        `A readmissão deve ser depois do desligamento (${yesterday.format('DD/MM/YYYY')})`
      )
    ).toBeVisible()

    await readmission.fill(today.format('YYYY-MM-DD'))
    await sheet.getByRole('button', { name: 'Readmitir' }).click()
    await expect(
      page.getByText('Funcionário readmitido com sucesso!')
    ).toBeVisible()
    await expect(
      sheet.getByText(`Admissão em ${today.format('DD/MM/YYYY')}`)
    ).toBeVisible()
    const previous = `de 03/02/2025 a ${yesterday.format('DD/MM/YYYY')}`
    await expect(sheet.getByText('Pedido de demissão')).toBeVisible()

    await sheet
      .getByRole('button', { name: `Editar o vínculo ${previous}` })
      .click()
    await sheet.getByLabel('Data da admissão').fill('2025-02-10')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      page.getByText('Vínculo anterior salvo com sucesso!')
    ).toBeVisible()
    await expect(
      sheet.getByText(`De 10/02/2025 a ${yesterday.format('DD/MM/YYYY')}`)
    ).toBeVisible()

    await sheet.getByRole('button', { name: 'Desfazer a readmissão' }).click()
    await whileEmployeesRefreshIsHeld(async () => {
      await page
        .getByRole('alertdialog', { name: 'Desfazer a readmissão?' })
        .getByRole('button', { name: 'Desfazer' })
        .click()
      await expect(
        page.getByText('Readmissão desfeita com sucesso!')
      ).toBeVisible()
      await expect(sheet.getByText('Nenhum vínculo anterior')).toBeVisible()
      await expect(
        sheet.getByRole('button', { name: 'Readmitir' })
      ).toBeVisible()
      await expect(
        sheet.getByRole('heading', { name: 'Vínculo atual' })
      ).toBeFocused()
    })
  })
})
