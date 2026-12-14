import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { userModel } from '@/models/user/model'
import { createTestPfx } from '@/tests/_utils/signing-certificate'
import orchestrator from '@/tests/orchestrator'

const PERIOD = { inicio: '2025-10-01', fim: '2025-10-31' }
// The company's AEJ lists only whoever punched or had a workday, so it takes a month of the mocked punches
// instead of depending on the schedules other test files link
const AEJ_PERIOD = { inicio: '2026-10-01', fim: '2026-10-31' }

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[0]
})

test.describe.configure({ mode: 'serial' })

test.describe('Time sheet', () => {
  test('Downloads the time sheet of an employee as a PDF', async ({ page }) => {
    await page.goto('/espelho-de-ponto')
    await page.getByLabel('Início').fill(PERIOD.inicio)
    await page.getByLabel('Fim').fill(PERIOD.fim)
    await page.getByRole('combobox', { name: 'Funcionário' }).click()
    await page.getByRole('option', { name: user.name, exact: true }).click()

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Baixar espelho' }).click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toMatch(
      /^espelho-de-ponto_.+_2025-10-01_2025-10-31\.pdf$/
    )
    const content = await readFile((await download.path())!)
    expect(content.subarray(0, 4).toString()).toBe('%PDF')
  })

  test('Downloads the hours evolution of an employee as a PDF', async ({
    page
  }) => {
    await page.goto('/espelho-de-ponto')
    await page.getByLabel('Início').fill(PERIOD.inicio)
    await page.getByLabel('Fim').fill(PERIOD.fim)
    await page.getByRole('combobox', { name: 'Modelo' }).click()
    await page.getByRole('option', { name: 'Evolução de horas' }).click()
    await page.getByRole('combobox', { name: 'Funcionário' }).click()
    await page.getByRole('option', { name: user.name, exact: true }).click()

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Baixar evolução de horas' }).click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toMatch(
      /^evolucao-de-horas_.+_2025-10-01_2025-10-31\.pdf$/
    )
    const content = await readFile((await download.path())!)
    expect(content.subarray(0, 4).toString()).toBe('%PDF')
    if (process.env.HOURS_EVOLUTION_PREVIEW) {
      await download.saveAs(process.env.HOURS_EVOLUTION_PREVIEW)
    }
  })

  test('Asks for the certificate before the AEJ, and for the CPF of the employees after it', async ({
    page
  }) => {
    await page.goto('/espelho-de-ponto')
    await expect(
      page.getByRole('status').filter({
        hasText: 'O AEJ ainda não pode ser gerado'
      })
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Baixar AEJ' })
    ).toBeDisabled()

    await page.goto('/configuracoes/empresa')
    const card = page.getByRole('region', { name: 'Certificado digital' })
    await card.locator('input[type="file"]').setInputFiles({
      name: 'certificado.pfx',
      mimeType: 'application/x-pkcs12',
      buffer: createTestPfx()
    })
    await expect(card.getByText('certificado.pfx')).toBeVisible()
    await card.getByLabel('Senha do certificado').fill('senha-errada')
    await card
      .getByLabel('E-mail do responsável pelo programa')
      .fill('contato@example.com')
    await card.getByRole('button', { name: 'Salvar certificado' }).click()
    await expect(card.getByText('Senha incorreta')).toBeVisible()

    await card.locator('input[type="file"]').setInputFiles({
      name: 'certificado.pfx',
      mimeType: 'application/x-pkcs12',
      buffer: createTestPfx()
    })
    await card.getByLabel('Senha do certificado').fill('senha-do-certificado')
    await card.getByRole('button', { name: 'Salvar certificado' }).click()
    await expect(page.getByText('Certificado salvo com sucesso!')).toBeVisible()
    await expect(card.getByText('EMPRESA TESTE LTDA')).toBeVisible()
    await expect(card.getByText('11.222.333/0001-81')).toBeVisible()

    await page.goto('/espelho-de-ponto')
    await page.getByLabel('Início').fill(AEJ_PERIOD.inicio)
    await page.getByLabel('Fim').fill(AEJ_PERIOD.fim)
    await page.getByRole('button', { name: 'Baixar AEJ' }).click()
    // The mocked employees come from the device, which has no CPF
    await expect(
      page.getByText(/^O AEJ precisa do CPF de cada funcionário do período/)
    ).toBeVisible()

    await page.goto('/configuracoes/empresa')
    await card.getByRole('button', { name: 'Remover certificado' }).click()
    await page
      .getByRole('alertdialog', { name: 'Remover o certificado?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(page.getByText('Certificado removido!')).toBeVisible()
    await expect(card.getByText('EMPRESA TESTE LTDA')).toHaveCount(0)
  })
})

test.describe('Accounting report', () => {
  test('Shows the values of each employee and downloads them as a spreadsheet', async ({
    page
  }) => {
    await page.goto(
      `/relatorio-da-contabilidade?${new URLSearchParams(PERIOD)}`
    )
    const table = page.getByRole('table', {
      name: 'Relatório da contabilidade de 01/10/2025 a 31/10/2025'
    })
    await expect(table.getByRole('row', { name: user.name })).toBeVisible()
    await expect(table.getByRole('rowheader', { name: 'Total' })).toBeVisible()

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Baixar planilha' }).click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toBe(
      'relatorio-da-contabilidade_2025-10-01_2025-10-31.xlsx'
    )
  })
})
