import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'

import { OWNER_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { synchronizationModel } from '@/models/synchronization/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

const owner = {
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
}

test.beforeAll(async () => {
  // Another company, so the mocked one keeps its device credentials
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  // Nothing listens on the HTTPS port of the test machine, so the connection is refused at once
  await deviceCredentialsModel.upsert(
    {
      companyId,
      model: DEFAULT_DEVICE_MODEL,
      ip: '127.0.0.1',
      login: faker.internet.username(),
      password: faker.internet.password()
    },
    TEST_ACTOR
  )
  await synchronizationModel.saveStartDate(
    {
      companyId,
      syncStartDate: '2026-01-01'
    },
    TEST_ACTOR
  )
  // A company without them isn't configured, and /dashboard would send the editor to /configuracoes
  await orchestrator.createOvertimeBands(companyId)
  await orchestrator.createMember({ ...owner, companyId, role: OWNER_ROLE })
})

const signIn = async (page: Page): Promise<void> => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel')
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(owner.email)
  await panel.getByLabel('Senha', { exact: true }).fill(owner.password)
  await panel.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/dashboard')
}

test.describe('Device errors', () => {
  test('Tells the editor to check the device when it is unreachable', async ({
    page
  }) => {
    await signIn(page)
    await page.goto('/registros-de-ponto')

    await page.getByRole('button', { name: 'Sincronizar' }).click()
    await page.getByRole('menuitem', { name: 'Novas batidas' }).click()

    await expect(
      page.getByText('O relógio de ponto não foi encontrado na rede.')
    ).toBeVisible()
    await expect(
      page.getByText(/Confira se o relógio de ponto está ligado/)
    ).toBeVisible()

    // The failure stays in the history, so the page shows it to whoever opens it
    await page.reload()
    await expect(
      page.getByRole('status').filter({
        hasText: 'A sincronização com o relógio falhou'
      })
    ).toContainText('O relógio de ponto não foi encontrado na rede.')
  })

  test('Refuses a period before the start date of the synchronization', async ({
    page
  }) => {
    await signIn(page)
    await page.goto('/registros-de-ponto')

    await page.getByRole('button', { name: 'Sincronizar' }).click()
    await page.getByRole('menuitem', { name: 'Período…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Sincronizar um período' })
    await dialog.getByLabel('Data inicial').fill('2025-12-01')
    await dialog.getByLabel('Data final').fill('2026-01-05')
    await dialog.getByRole('button', { name: 'Sincronizar' }).click()

    await expect(
      page.getByText(
        'O período começa antes da data de início da sincronização.'
      )
    ).toBeVisible()
  })
})
