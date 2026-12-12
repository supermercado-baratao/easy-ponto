import { faker } from '@faker-js/faker'
import { expect, test } from '@playwright/test'

import { VIEWER_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { restRuleModel } from '@/models/rest-rule/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

const viewer = {
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
}

const [employee] = deviceUsers

const RULE_NAME = 'Folga entre os dias 10 e 25'

test.beforeAll(async () => {
  // Another company, so the rests of the rule never reach the pages of the mocked one
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await userModel.createMany(mapDeviceUserToUser([employee], companyId))
  const [{ id: userId }] = await userModel.findManyByCompanyId(companyId)
  const { id: shiftPatternId } = await shiftPatternModel.create(
    {
      companyId,
      name: 'Seis por um',
      startDate: '2027-01-01',
      cycleLength: '7',
      ...Object.fromEntries(
        [1, 2, 3, 4, 5, 6].flatMap((day) => [
          [`day${day}Entry1`, '08:00'],
          [`day${day}Exit1`, '16:00']
        ])
      )
    },
    TEST_ACTOR
  )
  // The cycle starts on Monday, March 1, 2027, so the days off are the Sundays
  await shiftAssignmentModel.create(
    {
      companyId,
      userId,
      shiftPatternId,
      startDate: '2027-03-01',
      endDate: '',
      cycleStartDay: '1'
    },
    TEST_ACTOR
  )
  await restRuleModel.create({
    companyId,
    name: RULE_NAME,
    shiftPatternIds: [shiftPatternId],
    windowStartDay: '10',
    windowEndDay: '25',
    distances: '2, 4, 6, 1',
    holidayRest: 'window',
    blockedWeekdays: []
  })
  await orchestrator.createMember({ ...viewer, companyId, role: VIEWER_ROLE })
})

test.describe('Yearly calendar', () => {
  test('Shows the year of each employee with the days off the rules move', async ({
    page
  }) => {
    await page.goto('/entrar')
    const panel = page.getByRole('tabpanel')
    await panel.getByRole('textbox', { name: 'E-mail' }).fill(viewer.email)
    await panel.getByLabel('Senha', { exact: true }).fill(viewer.password)
    await panel.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/registros-de-ponto/)

    await page.goto('/calendario?ano=2027')
    const year = page.getByRole('region', { name: employee.name })
    await expect(year.getByText('Escala de 2027')).toBeVisible()

    const months = year.getByRole('table', {
      name: `Resumo dos meses de ${employee.name}`
    })
    await expect(
      months.getByRole('row', { name: /^Fevereiro/ }).locator('td')
    ).toHaveText(['0', '0', '0', '00:00', '00:00', '00:00'])
    await expect(
      months.getByRole('row', { name: /^Março Desatualizado/ })
    ).toBeVisible()

    const movedRests = year.getByRole('table', {
      name: `Folgas movidas de ${employee.name}`
    })
    await expect(
      movedRests.getByRole('row', { name: /^dom, 07\/03/ }).locator('td')
    ).toHaveText([/^\w{3}, \d{2}\/03$/, 'Adiada', 'Fora da janela', RULE_NAME])
    await expect(
      year
        .getByRole('table', { name: 'Março' })
        .getByText(/^7, Folga da escala trabalhada/)
    ).toBeAttached()

    await page
      .getByRole('table', { name: 'Resumo do ano de cada funcionário' })
      .getByRole('link', { name: employee.name })
      .click()
    await expect(page).toHaveURL(/funcionario=/)
    await page
      .getByRole('navigation', { name: 'Visualização' })
      .getByRole('link', { name: 'Mês' })
      .click()
    await expect(
      page.getByRole('heading', { name: 'Janeiro de 2027' })
    ).toBeVisible()
    await expect(page).toHaveURL(/funcionario=/)
  })
})
