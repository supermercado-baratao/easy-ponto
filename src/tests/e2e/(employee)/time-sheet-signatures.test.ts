import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'
import { CPF } from 'validation-br/cpf'

import { formatSignatureMonth } from '@/app/utils/time-sheet-signature'
import type { User } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { accountModel } from '@/models/account/model'
import { ADMIN_ROLE, getDefaultPassword } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

// The month that just ended, the first one the editor can send
const firstDay = wallClockNow().subtract(1, 'month').startOf('month')
const month = firstDay.format('YYYY-MM')
const monthLabel = formatSignatureMonth(month)

const admin = {
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
}

let employee: User

test.beforeAll(async () => {
  // Another company keeps the employee lists of the private tests as the mocks create them
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 1), companyId).map((user) => ({
      ...user,
      name: faker.person.fullName(),
      cpf: CPF.fake().value
    }))
  )
  await accountModel.createEmployeeAccounts(companyId)
  ;[employee] = await userModel.findManyByCompanyId(companyId)
  await accountModel.completePasswordChange(employee.authUserId!)
  const adminId = await orchestrator.createMember({
    ...admin,
    companyId,
    role: ADMIN_ROLE
  })
  const reasons = await punchReasonModel.findManyByCompanyId(companyId)
  for (const time of ['08:00', '17:00']) {
    await punchRecordModel.include({
      companyId,
      userId: employee.id,
      date: firstDay.add(2, 'day').format('YYYY-MM-DD'),
      time,
      reasonId: reasons.find(({ inclusion }) => inclusion)!.id,
      actorId: adminId,
      actorName: admin.name
    })
  }
})

const signInAsEmployee = async (page: Page): Promise<void> => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel', { name: 'CPF' })
  await page.getByRole('tab', { name: 'CPF' }).click()
  await panel.getByRole('textbox', { name: 'CPF' }).fill(employee.cpf!)
  await panel
    .getByLabel('Senha', { exact: true })
    .fill(getDefaultPassword(employee.name, employee.cpf!))
  await panel.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/meu-ponto')
}

const signInAsAdmin = async (page: Page): Promise<void> => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel')
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(admin.email)
  await panel.getByLabel('Senha', { exact: true }).fill(admin.password)
  await panel.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/(registros-de-ponto|configuracoes)/)
}

test.describe.serial('Time sheet signatures', () => {
  test('The admin sends the month that ended', async ({ page }) => {
    await signInAsAdmin(page)
    await page.goto(`/assinaturas?mes=${month}`)
    const form = page.getByRole('form', { name: 'Enviar para assinatura' })
    await expect(
      form.getByRole('checkbox', { name: employee.name })
    ).toBeChecked()
    await form.getByRole('button', { name: 'Enviar' }).click()

    await expect(
      page.getByText('Espelho enviado para 1 funcionário!')
    ).toBeVisible()
    await expect(form).toBeHidden()
    await expect(
      page
        .getByRole('table', { name: 'Funcionários do mês' })
        .getByRole('row', { name: employee.name })
    ).toContainText('Aguardando')
  })

  test('The employee disagrees with a comment, then agrees', async ({
    page
  }) => {
    await signInAsEmployee(page)
    const table = page.getByRole('table', {
      name: 'Assinatura do espelho de ponto'
    })
    const row = table.getByRole('row', { name: monthLabel })
    await expect(row).toContainText('Aguardando')

    await row
      .getByRole('button', { name: `Discordo do espelho de ${monthLabel}` })
      .click()
    const dialog = page.getByRole('dialog', {
      name: `Discordar do espelho de ${monthLabel}`
    })
    await dialog.getByRole('button', { name: 'Enviar' }).click()
    await expect(
      dialog.getByText('Diga o que está errado no espelho')
    ).toBeVisible()
    await dialog.getByLabel('Comentário').fill('Faltou o dia 5')
    await dialog.getByRole('button', { name: 'Enviar' }).click()
    await expect(dialog).toBeHidden()
    await expect(row).toContainText('Comentário: Faltou o dia 5')

    await row
      .getByRole('button', { name: `Concordo com o espelho de ${monthLabel}` })
      .click()
    await expect(row).toContainText('Concordou em')
    await expect(
      row.getByRole('button', {
        name: `Concordo com o espelho de ${monthLabel}`
      })
    ).toBeHidden()
  })

  test('The admin sees the answer', async ({ page }) => {
    await signInAsAdmin(page)
    await page.goto(`/assinaturas?mes=${month}`)

    await expect(
      page
        .getByRole('table', { name: 'Funcionários do mês' })
        .getByRole('row', { name: employee.name })
    ).toContainText('Concordou em')
  })
})
