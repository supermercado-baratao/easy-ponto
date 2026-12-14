import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'
import { CPF } from 'validation-br/cpf'

import type { User } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { accountModel } from '@/models/account/model'
import { ADMIN_ROLE, getDefaultPassword } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

// The first day of the previous month, so the requested punch is never in the future
const firstDay = dayjs(
  wallClockNow().subtract(1, 'month').startOf('month').format('YYYY-MM-DD')
)
const monthPath = `/meu-ponto?mes=${firstDay.format('YYYY-MM')}`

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
  await orchestrator.createMember({ ...admin, companyId, role: ADMIN_ROLE })
  const types = await justificationTypeModel.findManyByCompanyId(companyId)
  const medical = types.find(({ name }) => name === 'Atestado médico')!
  await justificationTypeModel.update({
    id: medical.id,
    companyId: medical.companyId,
    name: medical.name,
    description: medical.description,
    effect: 'excuse',
    countsAsAbsence: 'true',
    requestable: 'true'
  })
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

const openDayMenu = async (page: Page): Promise<void> => {
  await page.goto(monthPath)
  await page
    .getByRole('button', {
      name: `Solicitações de ${firstDay.format('DD/MM/YYYY')}`
    })
    .click()
}

test.describe.serial('Employee requests', () => {
  test('The employee asks for a punch and cancels a justification', async ({
    page
  }) => {
    await signInAsEmployee(page)

    for (const time of ['17:00', '18:00']) {
      await openDayMenu(page)
      await page
        .getByRole('menuitem', { name: 'Solicitar inclusão de batida' })
        .click()
      const punchDialog = page.getByRole('dialog', {
        name: 'Solicitar inclusão de batida'
      })
      await punchDialog.getByLabel('Horário').fill(time)
      await punchDialog.getByRole('combobox', { name: 'Motivo' }).click()
      await page.getByRole('option', { name: 'Esquecimento' }).click()
      await punchDialog
        .getByRole('button', { name: 'Enviar solicitação' })
        .click()
      await expect(punchDialog).toBeHidden()
    }

    await openDayMenu(page)
    await page.getByRole('menuitem', { name: 'Justificar ausência' }).click()
    const absenceDialog = page.getByRole('dialog', {
      name: 'Justificar ausência'
    })
    await absenceDialog.getByRole('combobox', { name: 'Tipo' }).click()
    await page.getByRole('option', { name: 'Atestado médico' }).click()
    await absenceDialog
      .getByRole('button', { name: 'Enviar solicitação' })
      .click()
    await expect(absenceDialog).toBeHidden()

    const requests = page.getByRole('table', { name: 'Minhas solicitações' })
    const date = firstDay.format('DD/MM/YYYY')
    await expect(
      requests.getByRole('row', { name: new RegExp(`${date} às 17:00`) })
    ).toContainText('Pendente')
    await requests
      .getByRole('button', {
        name: `Cancelar a solicitação de ${date} · Atestado médico`
      })
      .click()
    await expect(
      requests.getByRole('row', { name: /Atestado médico/ })
    ).toContainText('Cancelada')
  })

  test('The admin refuses one punch and approves the other, which reaches the employee', async ({
    page
  }) => {
    await signInAsAdmin(page)
    await page.goto('/solicitacoes')
    const table = page.getByRole('table', { name: 'Solicitações pendentes' })
    const subject = `${employee.name}, ${firstDay.format('DD/MM/YYYY')} às 17:00`
    const refusedSubject = `${employee.name}, ${firstDay.format('DD/MM/YYYY')} às 18:00`

    await expect(table.getByRole('row')).toHaveCount(3)
    await table
      .getByRole('button', {
        name: `Recusar a solicitação de ${refusedSubject}`
      })
      .click()
    const refuseDialog = page.getByRole('dialog', {
      name: 'Recusar solicitação'
    })
    await refuseDialog.getByRole('button', { name: 'Recusar' }).click()
    await expect(
      refuseDialog.getByText('Informe o motivo da recusa')
    ).toBeVisible()
    await refuseDialog
      .getByLabel('Motivo da recusa')
      .fill('A saída foi às 17:00')
    await refuseDialog.getByRole('button', { name: 'Recusar' }).click()
    await expect(refuseDialog).toBeHidden()
    await expect(table.getByRole('row')).toHaveCount(2)

    await table
      .getByRole('button', { name: `Aprovar a solicitação de ${subject}` })
      .click()
    await expect(
      page.getByText('Nenhuma solicitação esperando análise.')
    ).toBeVisible()

    await expect(
      page.getByRole('heading', { name: 'Solicitações pendentes' })
    ).toBeFocused()

    await page.goto('/solicitacoes?situacao=aprovadas')
    await expect(
      page.getByRole('table', { name: 'Solicitações aprovadas' })
    ).toContainText(admin.name)

    await page.context().clearCookies()
    await signInAsEmployee(page)
    await page.goto(monthPath)
    const date = firstDay.format('DD/MM/YYYY')
    const records = page.getByRole('table', { name: 'Registros do mês' })
    await expect(
      records.getByRole('row', { name: firstDay.format('DD/MM/YYYY') })
    ).toContainText('17:00*')
    await expect(
      page
        .getByRole('table', { name: 'Minhas solicitações' })
        .getByRole('row', {
          name: new RegExp(`${date} às 17:00`)
        })
    ).toContainText('Aprovada')
    await expect(
      page
        .getByRole('table', { name: 'Minhas solicitações' })
        .getByRole('row', {
          name: new RegExp(`${date} às 18:00`)
        })
    ).toContainText('Motivo: A saída foi às 17:00')
  })
})
