import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'
import * as xlsx from 'xlsx'

// A period before the mocked punches and the links the other files create, so the file holds no value that
// would need a payroll number
const EMPTY_PERIOD = { inicio: '2020-01-01', fim: '2020-01-31' }

test.describe.configure({ mode: 'serial' })

test.describe('Payroll export', () => {
  test('Saves the code of each event of the payroll', async ({ page }) => {
    await page.goto(
      `/relatorio-da-contabilidade?${new URLSearchParams(EMPTY_PERIOD)}`
    )
    await page.getByRole('button', { name: 'Códigos da folha' }).click()
    const sheet = page.getByRole('dialog', { name: 'Códigos da folha' })
    await sheet.getByLabel('Sobreaviso (1/3)').fill('601')
    await sheet.getByRole('button', { name: 'Salvar' }).click()

    await expect(page.getByText('Códigos salvos com sucesso!')).toBeVisible()
    await expect(sheet).toBeHidden()
    await page.getByRole('button', { name: 'Códigos da folha' }).click()
    await expect(sheet.getByLabel('Sobreaviso (1/3)')).toHaveValue('601')
  })

  test('Downloads the payroll export of the period', async ({ page }) => {
    await page.goto(
      `/relatorio-da-contabilidade?${new URLSearchParams(EMPTY_PERIOD)}`
    )
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Exportar para a folha' }).click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toBe(
      'exportacao-da-folha_2020-01-01_2020-01-31.xlsx'
    )
    const workbook = xlsx.read(await readFile((await download.path())!))
    expect(
      xlsx.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], {
        header: 1
      })
    ).toEqual([['Matrícula', 'Código', 'Quantidade']])
  })
})
