import { faker } from '@faker-js/faker'
import { expect, test } from '@playwright/test'

import { OWNER_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

const owner = {
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
}

const [employee] = deviceUsers

test.beforeAll(async () => {
  // Another company, so it starts without groups
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await userModel.createMany(mapDeviceUserToUser([employee], companyId))
  await orchestrator.createMember({ ...owner, companyId, role: OWNER_ROLE })
})

test.describe('Missing records', () => {
  test('Leads from an empty list and from a form to the create form, keeping what was typed', async ({
    page
  }) => {
    await page.goto('/entrar')
    const panel = page.getByRole('tabpanel')
    await panel.getByRole('textbox', { name: 'E-mail' }).fill(owner.email)
    await panel.getByLabel('Senha', { exact: true }).fill(owner.password)
    await panel.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).not.toHaveURL('/entrar')

    await page.goto('/grupos')
    await expect(page.getByText('Nenhum grupo cadastrado')).toBeVisible()
    await page
      .getByRole('button', { name: 'Cadastrar o primeiro grupo' })
      .click()
    const firstGroupSheet = page.getByRole('dialog', {
      name: 'Cadastrar grupo'
    })
    await expect(firstGroupSheet).toBeVisible()
    await firstGroupSheet.getByRole('button', { name: 'Cancelar' }).click()
    await expect(firstGroupSheet).toBeHidden()

    await page.goto('/funcionarios')
    await page.getByRole('button', { name: `Editar ${employee.name}` }).click()
    const sheet = page.getByRole('dialog', { name: 'Editar funcionário' })
    await sheet.getByLabel('Nº na folha').fill('123')
    await expect(sheet.getByText('Nenhum grupo cadastrado.')).toBeVisible()

    const popupPromise = page.waitForEvent('popup')
    await sheet
      .getByRole('link', { name: 'Cadastrar grupo (abre em outra aba)' })
      .click()
    const popup = await popupPromise
    await expect(popup).toHaveURL(/\/grupos\?cadastrar$/)
    const groupSheet = popup.getByRole('dialog', { name: 'Cadastrar grupo' })
    await groupSheet.getByLabel('Nome').fill('Frente de caixa')
    await groupSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(popup.getByText('Grupo salvo com sucesso!')).toBeVisible()
    await popup.close()

    // A headless page never hides, so the return to the tab is dispatched by hand
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange'))
    )
    await expect(
      sheet.getByRole('checkbox', { name: 'Frente de caixa' })
    ).toBeVisible()
    await expect(sheet.getByText('Não encontrou o grupo?')).toBeVisible()
    await expect(sheet.getByLabel('Nº na folha')).toHaveValue('123')
  })
})
