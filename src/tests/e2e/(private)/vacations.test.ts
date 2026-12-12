import { expect, type Page, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { userModel } from '@/models/user/model'
import { vacationPlanModel } from '@/models/vacation-plan/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

// Acquisition period from 2032-03-01 to 2033-02-28, in the future, so no absence reduces the days
const ADMISSION_DATE = '2032-03-01'
const ACQUISITION = 'de 01/03/2032 a 28/02/2033'

let first: User
let second: User
let onLeave: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  ;[first, second, onLeave] = users.slice(20, 23)
  await userModel.updateMany(
    [first, second, onLeave].map(({ id }) => ({
      id,
      admissionDate: dayjs(ADMISSION_DATE).toDate()
    }))
  )
  await vacationPlanModel.create({
    companyId,
    userId: onLeave.id,
    acquisitionStart: ADMISSION_DATE,
    startDate: '2033-10-17',
    endDate: '2033-11-15'
  })
  const types = await justificationTypeModel.findManyByCompanyId(companyId)
  await justificationModel.create(
    {
      companyId,
      userId: onLeave.id,
      typeId: types.find(
        ({ vacationEffect }) => vacationEffect === 'inss-benefit'
      )!.id,
      startDate: '2032-04-01',
      endDate: '2032-10-31',
      startTime: '',
      endTime: '',
      note: ''
    },
    TEST_ACTOR
  )
})

const planVacation = async (
  page: Page,
  user: User,
  startDate: string,
  endDate: string
) => {
  await page
    .getByRole('button', {
      name: `Planejar as férias de ${user.name} do período aquisitivo ${ACQUISITION}`
    })
    .click()
  const sheet = page.getByRole('dialog', { name: 'Planejar férias' })
  await sheet.getByLabel('Data inicial').fill(startDate)
  await sheet.getByLabel('Data final').fill(endDate)
  await sheet.getByRole('button', { name: 'Salvar' }).click()
  return sheet
}

test.describe('Vacations', () => {
  test('Plans the vacation periods of each acquisition period and shows the year by month', async ({
    page
  }) => {
    await page.goto('/ferias?ano=2033')
    const table = page.getByRole('table', {
      name: 'Planejamento das férias de 2033'
    })
    const july = page.getByRole('listitem', { name: 'Julho' })
    const getRow = (user: User) => table.getByRole('row', { name: user.name })

    await expect(getRow(first).locator('th, td')).toHaveText([
      first.name,
      '01/03/2032 a 28/02/2033',
      '28/02/2034',
      '0',
      '30 dias',
      '30 dias',
      'Sem planejamento',
      'Vender 1/3'
    ])

    const sheet = await planVacation(page, first, '2033-07-01', '2033-07-27')
    await expect(sheet.getByLabel('Data final')).toHaveAccessibleDescription(
      'Sobrariam 3 dias de férias, que não formam outro período de pelo menos 5 dias'
    )
    await sheet.getByLabel('Data final').fill('2033-07-20')
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()
    await expect(getRow(first).getByRole('cell').nth(5)).toContainText(
      '01/07/2033 a 20/07/2033 (20 dias)Planejadas'
    )
    await expect(getRow(first).getByRole('cell').nth(4)).toHaveText('10 dias')

    await getRow(first)
      .getByRole('button', {
        name: `Vender 1/3 das férias de ${first.name} do período aquisitivo ${ACQUISITION}`
      })
      .click()
    await expect(getRow(first).getByRole('cell').nth(3)).toHaveText(
      '20 dias10 dias vendidos'
    )
    await expect(getRow(first).getByRole('cell').nth(4)).toHaveText('0 dias')

    await planVacation(page, second, '2033-07-15', '2033-08-13')
    await expect(july).toContainText('2 funcionários')
    await expect(july.getByText(first.name)).toBeVisible()
    await expect(
      page.getByRole('listitem', { name: 'Agosto' }).getByText(second.name)
    ).toBeVisible()

    await page
      .getByRole('button', {
        name: `Remover as férias de ${second.name} de 15/07/2033 a 13/08/2033`
      })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover férias?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(july).toContainText('1 funcionário')
    await expect(getRow(second).getByRole('cell').nth(5)).toHaveText(
      'Sem planejamento'
    )

    await page.getByRole('link', { name: 'Próximo ano' }).click()
    await expect(
      page
        .getByRole('table', { name: 'Planejamento das férias de 2034' })
        .getByRole('row', { name: first.name })
        .filter({ hasText: '01/03/2033 a 28/02/2034' })
    ).toBeVisible()
  })

  test('Shows the lost acquisition period and removes the vacation planned in it', async ({
    page
  }) => {
    await page.goto('/ferias?ano=2033')
    const table = page.getByRole('table', {
      name: 'Planejamento das férias de 2033'
    })
    const lostRow = table
      .getByRole('row', { name: onLeave.name })
      .filter({ hasText: 'Férias perdidas' })
    await expect(lostRow).toContainText(
      'Férias perdidas: Benefício do INSS por 214 dias nos 12 meses do período'
    )
    await expect(lostRow).toContainText(
      'Novo período aquisitivo a partir de 01/11/2032'
    )

    await lostRow
      .getByRole('button', {
        name: `Remover as férias de ${onLeave.name} de 17/10/2033 a 15/11/2033`
      })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover férias?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(lostRow).not.toContainText('17/10/2033')
    await expect(
      table.getByRole('columnheader', { name: 'Funcionário' })
    ).toBeFocused()
  })
})
