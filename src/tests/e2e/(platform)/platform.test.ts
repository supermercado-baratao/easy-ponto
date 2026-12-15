import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'

import { VIEWER_ROLE } from '@/models/account/utils'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

const signIn = async (
  page: Page,
  { email, password }: { email: string; password: string }
): Promise<void> => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel')
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(email)
  await panel.getByLabel('Senha', { exact: true }).fill(password)
  await panel.getByRole('button', { name: 'Entrar' }).click()
}

test.describe('Platform', () => {
  test('Creates a company with its owner from the company menu', async ({
    page,
    browser
  }) => {
    const data = {
      companyName: faker.company.name(),
      name: faker.person.fullName(),
      email: faker.internet.email().toLowerCase(),
      password: faker.internet.password({ length: 12 })
    }
    await page.goto('/registros-de-ponto')
    await page.getByRole('button', { name: /\(menu de empresas\)$/ }).click()
    await page.getByRole('menuitem', { name: 'Cadastrar empresa' }).click()
    await expect(page).toHaveURL('/plataforma/cadastrar-empresa')

    await page.getByLabel('Nome da empresa').fill(data.companyName)
    await page.getByLabel('Nome do proprietário').fill(data.name)
    await page.getByLabel('E-mail do proprietário').fill(data.email)
    await page.getByRole('button', { name: 'Cadastrar' }).click()
    await expect(
      page.getByText('A senha deve ter pelo menos 8 caracteres')
    ).toBeVisible()
    await expect(page.getByLabel('Nome da empresa')).toHaveValue(
      data.companyName
    )

    await page.getByLabel('Senha temporária').fill(data.password)
    await page.getByRole('button', { name: 'Cadastrar' }).click()
    await expect(page).toHaveURL('/plataforma')
    const row = page
      .getByRole('table', { name: 'Empresas' })
      .getByRole('row', { name: new RegExp(data.companyName) })
    await expect(row).toContainText(data.email)
    await expect(row).toContainText('Nunca')

    const ownerContext = await browser.newContext({
      storageState: SIGNED_OUT_STORAGE_STATE
    })
    const ownerPage = await ownerContext.newPage()
    await signIn(ownerPage, data)
    await expect(ownerPage).toHaveURL('/trocar-senha')
    await ownerContext.close()
  })

  test('Sends whoever is not a platform admin back to their home', async ({
    browser
  }) => {
    const viewer = {
      name: faker.person.fullName(),
      email: faker.internet.email().toLowerCase(),
      password: faker.internet.password({ length: 12 })
    }
    await orchestrator.createMember({
      ...viewer,
      companyId: await orchestrator.findMockedCompanyId(),
      role: VIEWER_ROLE
    })
    const context = await browser.newContext({
      storageState: SIGNED_OUT_STORAGE_STATE
    })
    const page = await context.newPage()
    await signIn(page, viewer)
    await expect(page).toHaveURL('/registros-de-ponto')

    await page.goto('/plataforma')
    await expect(page).toHaveURL('/registros-de-ponto')
    await page.goto('/plataforma/cadastrar-empresa')
    await expect(page).toHaveURL('/registros-de-ponto')
    await context.close()
  })
})
