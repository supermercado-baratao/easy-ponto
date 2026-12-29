import { faker } from '@faker-js/faker'
import { expect, test } from '@playwright/test'

import { ADMIN_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

const admin = {
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
}

// A company of its own, so the mocked one keeps its device for the other tests
test.beforeAll(async () => {
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await orchestrator.registerDevice({ companyId, ip: '10.0.0.1' })
  await orchestrator.createMember({ ...admin, companyId, role: ADMIN_ROLE })
})

test('Adds a second device and deactivates the first one', async ({ page }) => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel')
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(admin.email)
  await panel.getByLabel('Senha', { exact: true }).fill(admin.password)
  await panel.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/configuracoes')
  await page.goto('/configuracoes/relogio')

  await page.getByRole('button', { name: 'Adicionar relógio' }).click()
  const sheet = page.getByRole('dialog', { name: 'Adicionar relógio' })
  await sheet.getByLabel('Nome').fill('Depósito')
  await sheet.getByLabel('Endereço IPV4').fill('10.0.0.1')
  await sheet.getByLabel('Login').fill('admin')
  await sheet.getByLabel('Senha').fill('segredo')
  await sheet.getByLabel('Sincronizar a partir de').fill('2026-12-01')
  await sheet.getByRole('button', { name: 'Adicionar' }).click()
  await expect(
    page.getByText('O relógio Entrada já usa este endereço IP.')
  ).toBeVisible()
  await expect(sheet.getByLabel('Nome')).toHaveValue('Depósito')

  await sheet.getByLabel('Endereço IPV4').fill('10.0.0.2')
  await sheet.getByLabel('Senha').fill('segredo')
  await sheet.getByRole('button', { name: 'Adicionar' }).click()
  await expect(sheet).toBeHidden()
  const table = page.getByRole('table', { name: 'Relógios da empresa' })
  await expect(
    table.getByRole('row').filter({ hasText: 'Depósito' })
  ).toContainText('10.0.0.2')

  await table.getByRole('button', { name: 'Desativar Entrada' }).click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Desativar' })
    .click()
  await expect(
    table.getByRole('row').filter({ hasText: 'Entrada' })
  ).toContainText('Desativado em')
  await expect(
    table.getByRole('button', { name: 'Reativar Entrada' })
  ).toBeVisible()
})
