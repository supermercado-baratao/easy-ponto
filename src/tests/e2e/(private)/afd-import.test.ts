import { faker } from '@faker-js/faker'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { ADMIN_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { synchronizationModel } from '@/models/synchronization/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import {
  DEVICE_COMPANY,
  SERIAL_NUMBER,
  startSynchronization
} from '@/tests/_utils/synchronization'
import orchestrator from '@/tests/orchestrator'

const createPunchLine = (nsr: number): string =>
  `${nsr.toString().padStart(9, '0')}3011020250727000000000099687a`

const AFD = [1, 2].map((nsr) => createPunchLine(nsr)).join('\r\n')

const openDialog = async (page: Page) => {
  await page.goto('/configuracoes/relogio')
  await page.getByRole('button', { name: 'Importar AFD' }).click()
  return page.getByRole('alertdialog')
}

const chooseFile = async (
  page: Page,
  dialog: Locator,
  { name, content }: { name: string; content: string }
) => {
  const fileChooserPromise = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Escolher arquivo' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(content)
  })
}

test.describe('AFD import', () => {
  test('Explains that the serial number comes from the first synchronization', async ({
    page
  }) => {
    const dialog = await openDialog(page)

    await expect(dialog).toContainText(
      'O número de fabricação do relógio da empresa ainda não é conhecido'
    )
    await expect(dialog.getByRole('button', { name: 'Importar' })).toHaveCount(
      0
    )
  })

  test.describe('With the serial number of the device', () => {
    test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

    const admin = {
      name: faker.person.fullName(),
      email: faker.internet.email().toLowerCase(),
      password: faker.internet.password({ length: 12 })
    }

    // A company of its own, so the mocked one keeps no serial number for the other tests
    test.beforeAll(async () => {
      const company = await companyModel.create(
        orchestrator.createCompanyData()
      )
      await deviceCredentialsModel.upsert(
        {
          model: DEFAULT_DEVICE_MODEL,
          companyId: company.id,
          ip: faker.internet.ipv4(),
          login: faker.internet.username(),
          password: faker.internet.password()
        },
        TEST_ACTOR
      )
      await startSynchronization(company.id)
      const { id } = await synchronizationModel.start({
        companyId: company.id,
        origin: 'automatic'
      })
      await synchronizationModel.receiveDevice({
        id,
        companyId: company.id,
        device: {
          serialNumber: SERIAL_NUMBER,
          company: DEVICE_COMPANY,
          users: []
        }
      })
      await synchronizationModel.finish({ id, companyId: company.id })
      await orchestrator.createMember({
        ...admin,
        companyId: company.id,
        role: ADMIN_ROLE
      })
    })

    test.beforeEach(async ({ page }) => {
      await page.goto('/entrar')
      const panel = page.getByRole('tabpanel')
      await panel.getByRole('textbox', { name: 'E-mail' }).fill(admin.email)
      await panel.getByLabel('Senha', { exact: true }).fill(admin.password)
      await panel.getByRole('button', { name: 'Entrar' }).click()
      await expect(page).toHaveURL('/configuracoes')
    })

    test('Imports the file only after the serial number of the device is typed', async ({
      page
    }) => {
      const dialog = await openDialog(page)
      await expect(dialog).toContainText(SERIAL_NUMBER)
      await chooseFile(page, dialog, { name: 'afd.txt', content: AFD })
      const importButton = dialog.getByRole('button', { name: 'Importar' })
      const serialNumber = dialog.getByRole('textbox', {
        name: `Para confirmar, digite ${SERIAL_NUMBER}`
      })

      await serialNumber.fill('00000000000000043')
      await expect(importButton).toBeDisabled()
      await serialNumber.fill(SERIAL_NUMBER)
      await importButton.click()

      await expect(page.getByText('AFD importado com sucesso!')).toBeVisible()
      await expect(
        page.getByText('2 batidas novas foram salvas.')
      ).toBeVisible()
      await expect(
        page
          .getByRole('table', { name: 'Últimas sincronizações' })
          .getByRole('row')
          .nth(1)
      ).toContainText('Arquivo AFD')
    })

    test('Points to the line of a file that is not an AFD, sending nothing', async ({
      page
    }) => {
      const dialog = await openDialog(page)
      await chooseFile(page, dialog, {
        name: 'relatorio.txt',
        content: `${createPunchLine(1)}\r\nRelatório\r\n`
      })
      await dialog
        .getByRole('textbox', {
          name: `Para confirmar, digite ${SERIAL_NUMBER}`
        })
        .fill(SERIAL_NUMBER)
      await dialog.getByRole('button', { name: 'Importar' }).click()

      await expect(
        page.getByText('A linha 2 do arquivo não é um registro do AFD.')
      ).toBeVisible()
    })
  })
})
