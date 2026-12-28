import { faker } from '@faker-js/faker'
import { expect, test } from '@playwright/test'

import { ADMIN_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { DeviceSwapPendingError } from '@/models/synchronization/errors'
import { synchronizationModel } from '@/models/synchronization/model'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import {
  DEVICE_COMPANY,
  SERIAL_NUMBER,
  startSynchronization
} from '@/tests/_utils/synchronization'
import orchestrator from '@/tests/orchestrator'

const withoutCpf = { ...deviceUsers[0], cpf: null }

const NEW_SERIAL_NUMBER = '00000000000000043'

const sendDevice = async (companyId: string, serialNumber: string) => {
  const { id } = await synchronizationModel.start({
    companyId,
    origin: 'automatic'
  })
  try {
    await synchronizationModel.receiveDevice({
      id,
      companyId,
      device: { serialNumber, company: DEVICE_COMPANY, users: [] }
    })
    await synchronizationModel.finish({ id, companyId })
  } catch (error) {
    if (!(error instanceof DeviceSwapPendingError)) throw error
  }
}

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

const admin = {
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
}

// A company of its own, so the mocked one keeps its device for the other tests
test.beforeAll(async () => {
  const company = await companyModel.create(orchestrator.createCompanyData())
  await userModel.createMany(mapDeviceUserToUser([withoutCpf], company.id))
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
  await sendDevice(company.id, SERIAL_NUMBER)
  await sendDevice(company.id, NEW_SERIAL_NUMBER)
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
  await page.goto('/configuracoes/relogio')
})

test.describe('Device swap', () => {
  test('Confirms the device the agent found, keeping the previous one', async ({
    page
  }) => {
    const alert = page.getByRole('status').filter({
      hasText: 'O agente encontrou outro relógio de ponto'
    })
    await expect(alert).toContainText(NEW_SERIAL_NUMBER)
    await expect(alert.getByRole('listitem')).toHaveText([withoutCpf.name])

    await alert.getByRole('button', { name: 'Confirmar a troca' }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Confirmar a troca' })
      .click()

    await expect(page.getByText('Troca do relógio confirmada!')).toBeVisible()
    await expect(alert).toHaveCount(0)
    await expect(
      page.getByRole('table', { name: 'Relógios da empresa' })
    ).toBeFocused()
    const devices = page.getByRole('table', { name: 'Relógios da empresa' })
    await expect(
      devices.getByRole('row').filter({ hasText: NEW_SERIAL_NUMBER })
    ).toContainText('Atual')
    await expect(
      devices.getByRole('row').filter({ hasText: SERIAL_NUMBER })
    ).toContainText('Substituído em')
  })
})
