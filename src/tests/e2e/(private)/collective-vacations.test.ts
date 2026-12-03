import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'

import { dayjs } from '@/infra/dayjs'
import { OWNER_ROLE, VIEWER_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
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

// 5 months of contract by the start, in the future, so no absence reduces the days
const ADMISSION_DATE = '2033-02-01'
const DATES = '05/07/2033 a 24/07/2033'

let employeeName: string

test.beforeAll(async () => {
  // Another company, so the collective vacation never reaches the employees of the mocked one
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 1), companyId)
  )
  const [user] = await userModel.findManyByCompanyId(companyId)
  employeeName = user.name
  await userModel.updateMany([
    { id: user.id, admissionDate: dayjs(ADMISSION_DATE).toDate() }
  ])
  await orchestrator.createMember({ ...owner, companyId, role: OWNER_ROLE })
  await orchestrator.createMember({ ...viewer, companyId, role: VIEWER_ROLE })
})

const signIn = async (page: Page, { email, password }: typeof owner) => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel')
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(email)
  await panel.getByLabel('Senha', { exact: true }).fill(password)
  await panel.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).not.toHaveURL('/entrar')
}

const selectOption = async (page: Page, label: string, option: string) => {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

test.describe('Collective vacations', () => {
  test('Previews, saves and removes a collective vacation, which a viewer only sees', async ({
    page,
    browser
  }) => {
    await signIn(page, owner)
    await page.goto('/ferias?ano=2033')
    const planButton = page.getByRole('button', {
      name: 'Planejar férias coletivas'
    })
    await planButton.click()
    const sheet = page.getByRole('dialog', {
      name: 'Planejar férias coletivas'
    })
    await sheet.getByLabel('Data inicial').fill('2033-07-05')
    await sheet.getByLabel('Data final').fill('2033-07-24')
    await selectOption(page, 'Tipo de justificativa das férias', 'Férias')
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    await expect(
      sheet.getByRole('combobox', {
        name: 'Tipo de justificativa da licença remunerada'
      })
    ).toHaveAccessibleDescription(/Selecione o tipo da licença remunerada/)

    await selectOption(
      page,
      'Tipo de justificativa da licença remunerada',
      'Licença'
    )
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    const preview = sheet.getByRole('table', {
      name: 'Prévia das férias coletivas'
    })
    await expect(
      preview.getByRole('row', { name: employeeName }).locator('th, td')
    ).toHaveText([
      employeeName,
      '13 dias',
      '7 dias',
      'Novo período aquisitivo a partir de 05/07/2033'
    ])

    await expect(sheet.getByRole('group', { name: 'Prévia' })).toBeFocused()

    await sheet.getByRole('button', { name: 'Voltar' }).click()
    await expect(sheet.getByLabel('Data inicial')).toHaveValue('2033-07-05')
    await expect(sheet.getByLabel('Data inicial')).toBeFocused()
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()

    const row = page
      .getByRole('table', { name: 'Férias coletivas de 2033' })
      .getByRole('row', { name: DATES })
    await expect(row).toContainText('Toda a empresa')
    await expect(row).toContainText('20/06/2033')
    const plan = page
      .getByRole('table', { name: 'Planejamento das férias de 2033' })
      .getByRole('row', { name: employeeName })
    await expect(plan).toContainText('5/12, encerrado pelas férias coletivas')
    await expect(plan).toContainText('05/07/2033 a 17/07/2033 (13 dias)')

    const viewerContext = await browser.newContext({
      storageState: SIGNED_OUT_STORAGE_STATE
    })
    const viewerPage = await viewerContext.newPage()
    await signIn(viewerPage, viewer)
    await viewerPage.goto('/ferias?ano=2033')
    await expect(
      viewerPage
        .getByRole('table', { name: 'Férias coletivas de 2033' })
        .getByRole('row', { name: DATES })
    ).toBeVisible()
    await expect(
      viewerPage.getByRole('button', { name: /férias coletivas/ })
    ).toHaveCount(0)
    await viewerContext.close()

    await row
      .getByRole('button', { name: /^Remover as férias coletivas/ })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover férias coletivas?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(page.getByText('Sem férias coletivas em 2033')).toBeVisible()
    await expect(planButton).toBeFocused()
  })
})
