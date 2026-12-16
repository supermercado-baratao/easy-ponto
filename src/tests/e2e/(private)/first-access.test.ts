import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'

import { OWNER_ROLE, VIEWER_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

const createAccount = () => ({
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
})

const owner = createAccount()
const viewer = createAccount()

test.beforeAll(async () => {
  // A company of its own, without the device, keeps the mocked company as the other tests expect it
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await orchestrator.createMember({ ...owner, companyId, role: OWNER_ROLE })
  await orchestrator.createMember({ ...viewer, companyId, role: VIEWER_ROLE })
})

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

test.describe('Company without the device', () => {
  test('Sends the owner to the settings', async ({ page }) => {
    await signIn(page, owner)

    await expect(page).toHaveURL('/configuracoes')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Falta/)

    await page.goto('/dashboard')
    await expect(page).toHaveURL('/configuracoes')
  })

  test('Proposes the overtime percentages of the law and saves them as they are', async ({
    page
  }) => {
    await signIn(page, owner)
    await expect(page).toHaveURL('/configuracoes')
    await page.goto('/configuracoes/adicionais')
    await page.getByRole('button', { name: 'Definir adicionais' }).click()
    const sheet = page.getByRole('dialog')
    const percentage = (dayKind: string) =>
      sheet
        .getByRole('group', { name: dayKind })
        .getByLabel('Adicional de todas as horas extras (%)')

    await expect(percentage('Dia útil')).toBeFocused()
    await expect(percentage('Dia útil')).toHaveValue('50')
    await expect(percentage('Folga')).toHaveValue('100')
    await expect(percentage('Feriado')).toHaveValue('100')
    await sheet.getByRole('button', { name: 'Salvar adicionais' }).click()

    await expect(sheet).toBeHidden()
    await expect(page.getByText('Todas as horas extras: 50%')).toBeVisible()
    await expect(page.getByText('Todas as horas extras: 100%')).toHaveCount(2)
  })

  test('Keeps the viewer on the dashboard', async ({ page }) => {
    await signIn(page, viewer)

    await expect(page).toHaveURL('/dashboard')
  })
})
