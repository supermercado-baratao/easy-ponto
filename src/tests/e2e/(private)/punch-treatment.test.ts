import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import orchestrator, { MOCKED_ADMIN } from '@/tests/orchestrator'

// Before the mocked AFD, so the day has only the punch created here
const DATE = '2024-02-05'
const DEVICE_NSR = 900_001

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[6]
  await punchRecordModel.createManyExistentsInAfd([
    {
      companyId,
      deviceId: await orchestrator.findMockedDeviceId(),
      userId: user.id,
      datetime: new Date(`${DATE}T12:00:00Z`),
      afdDatetime: new Date(`${DATE}T12:00:00Z`),
      nsr: DEVICE_NSR,
      registrationType: '3',
      hexadecimalCheckDigit: 'abcd'
    }
  ])
})

test.describe('Punch treatment', () => {
  test('Includes, disregards and restores the punches of a day', async ({
    page
  }) => {
    await page.goto(
      `/registros-de-ponto?${new URLSearchParams({ funcionario: user.id, inicio: DATE, fim: DATE })}`
    )
    const table = page.getByRole('table', { name: 'Registros de ponto' })

    const openSheet = async () => {
      await page.getByRole('button', { name: 'Ações de 05/02/2024' }).click()
      await page.getByRole('menuitem', { name: 'Tratar batidas' }).click()
      return page.getByRole('dialog', { name: 'Batidas de 05/02/2024' })
    }

    let sheet = await openSheet()
    await expect(sheet.getByLabel('Data')).toHaveValue('05/02/2024')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet.getByText('Informe o horário')).toBeVisible()
    await expect(sheet.getByLabel('Horário')).toBeFocused()

    await sheet.getByLabel('Horário').fill('08:00')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    const reason = sheet.getByRole('combobox', { name: 'Motivo' })
    await expect(reason).toHaveAttribute('aria-invalid', 'true')
    await expect(reason).toBeFocused()
    await reason.click()
    await expect(
      page.getByRole('option', { name: 'Batida duplicada' })
    ).toHaveCount(0)
    await page.getByRole('option', { name: 'Esquecimento' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Batida das 08:00 incluída.')).toBeVisible()
    const punches = sheet.getByRole('list', { name: 'Batidas do dia' })
    await expect(punches.getByRole('listitem')).toHaveCount(2)
    await expect(punches.getByText('Esquecimento')).toBeVisible()

    await sheet
      .getByRole('button', { name: 'Desconsiderar a batida das 12:00' })
      .click()
    await expect(
      sheet.getByRole('combobox', {
        name: 'Motivo para desconsiderar a batida das 12:00'
      })
    ).toBeFocused()
    await sheet
      .getByRole('combobox', {
        name: 'Motivo para desconsiderar a batida das 12:00'
      })
      .click()
    await page.getByRole('option', { name: 'Batida por engano' }).click()
    await sheet
      .getByRole('button', { name: 'Desconsiderar', exact: true })
      .click()
    await expect(page.getByText('Batida desconsiderada!')).toBeVisible()
    await expect(punches.getByText('Batida por engano')).toBeVisible()

    // The open sheet makes the rest of the page inert
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(
      table.getByRole('cell', {
        name: '08:00 (incluída: Esquecimento)'
      })
    ).toBeVisible()
    await expect(
      table.getByRole('columnheader', { name: 'Desconsideradas' })
    ).toBeVisible()
    await expect(
      table.getByText('12:00 (desconsiderada: Batida por engano)')
    ).toBeAttached()

    sheet = await openSheet()
    await sheet
      .getByRole('button', { name: 'Restaurar a batida das 12:00' })
      .click()
    await expect(page.getByText('Batida restaurada!')).toBeVisible()
    await sheet
      .getByRole('button', { name: 'Remover a batida das 08:00' })
      .click()
    await sheet
      .getByRole('button', {
        name: 'Confirmar remoção da batida das 08:00'
      })
      .click()
    await expect(page.getByText('Batida removida!')).toBeVisible()
    await expect(punches.getByRole('listitem')).toHaveCount(1)
    const history = sheet.getByRole('region', { name: 'Histórico' })
    await expect(history.getByRole('listitem')).toHaveCount(4)
    await expect(
      history.getByText(
        'Removeu a batida das 08:00. Motivo da inclusão: Esquecimento'
      )
    ).toBeVisible()
    await expect(
      history.getByText(
        'Restaurou a batida das 12:00. Motivo da desconsideração: Batida por engano'
      )
    ).toBeVisible()
    await expect(
      history.getByText(new RegExp(`^${MOCKED_ADMIN.name}, `))
    ).toHaveCount(4)

    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(
      table.getByRole('columnheader', { name: 'Desconsideradas' })
    ).toHaveCount(0)
    await expect(table.getByRole('cell', { name: '12:00' })).toBeVisible()
    await expect(table.getByText('08:00')).toHaveCount(0)
  })
})
