import { expect, type Page, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

const PERIOD = { initialDate: '2025-10-01', finalDate: '2025-10-31' }
const MANUAL_PUNCH_DATETIME = '2025-10-15T23:00:00.000Z'
const MANUAL_PUNCH_REASON = 'Esqueceu de bater o ponto'
// Before the mocked AFD, so the employee has only the punches created here
const JOURNEY_PERIOD = { initialDate: '2024-01-07', finalDate: '2024-01-09' }
const JOURNEY_PUNCH_TIMES = ['07:00', '11:00', '13:00', '17:30']

let users: User[]

const getHref = (userId: string, { initialDate, finalDate } = PERIOD): string =>
  `/registros-de-ponto?${new URLSearchParams({ funcionario: userId, inicio: initialDate, fim: finalDate })}`

const expectSelectedUser = async (page: Page, user: User): Promise<void> => {
  await expect(page).toHaveURL(getHref(user.id))
  await expect(
    page.getByRole('heading', { name: user.name, level: 2 })
  ).toBeAttached()
  await expect(
    page.getByRole('combobox', { name: 'Funcionário' })
  ).toContainText(user.name)
}

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  users = await userModel.findManyByCompanyId(companyId)
  await punchRecordModel.createManyNonExistentInAfd([
    {
      companyId,
      userId: users[0].id,
      datetime: new Date(MANUAL_PUNCH_DATETIME),
      reason: MANUAL_PUNCH_REASON
    },
    ...JOURNEY_PUNCH_TIMES.map((time) => ({
      companyId,
      userId: users[5].id,
      datetime: new Date(`2024-01-08T${time}:00.000Z`),
      reason: MANUAL_PUNCH_REASON
    }))
  ])
  await orchestrator.assignShift({
    companyId,
    userId: users[5].id,
    startDate: '2024-01-01',
    days: [
      ['07:00', '11:00', '13:00', '17:00'],
      ['07:00', '11:00', '13:00', '17:00'],
      [],
      [],
      [],
      [],
      []
    ]
  })
})

test.describe('Punch Records Page', () => {
  test('Shows the first employee when no employee is chosen', async ({
    page
  }) => {
    await page.goto('/registros-de-ponto')

    await expect(
      page.getByRole('heading', { name: users[0].name, level: 2 })
    ).toBeAttached()
    await expect(
      page.getByRole('link', { name: 'Funcionário anterior' })
    ).toHaveAttribute('aria-disabled', 'true')
  })

  test('Switches the employee through the arrows', async ({ page }) => {
    await page.goto(getHref(users[0].id))

    await page
      .getByRole('link', { name: `Próximo funcionário: ${users[1].name}` })
      .click()
    await expectSelectedUser(page, users[1])

    await page
      .getByRole('link', { name: `Funcionário anterior: ${users[0].name}` })
      .click()
    await expectSelectedUser(page, users[0])
  })

  test('Switches the employee through the select', async ({ page }) => {
    await page.goto(getHref(users[0].id))

    await page.getByRole('combobox', { name: 'Funcionário' }).click()
    await page.getByRole('option', { name: users[2].name, exact: true }).click()

    await expectSelectedUser(page, users[2])
  })

  test('Filters the punch records by period', async ({ page }) => {
    const period = { initialDate: '2025-11-03', finalDate: '2025-11-07' }
    const user = users[1]
    await page.goto(getHref(user.id))

    await page.getByLabel('Início').fill(period.initialDate)
    await page.getByLabel('Fim').fill(period.finalDate)
    await page.getByRole('button', { name: 'Filtrar' }).click()

    await expect(page).toHaveURL(getHref(user.id, period))
    const days = await punchRecordModel.findManyByDay({
      companyId: await orchestrator.findMockedCompanyId(),
      userId: user.id,
      ...period
    })
    const rows = page
      .getByRole('table', { name: 'Registros de ponto' })
      .locator('tbody tr')
    await expect(rows).toHaveCount(days.length)
    for (const [index, { date, punchRecords }] of days.entries()) {
      const row = rows.nth(index)
      await expect(row).toContainText(dayjs(date).format('DD/MM/YYYY'))
      await expect(
        row.getByRole('list').first().getByRole('listitem')
      ).toHaveText(
        punchRecords.map(({ datetime }) => dayjs(datetime).format('HH:mm'))
      )
    }
  })

  test('Lets the keyboard reach the scroll area of the records', async ({
    page
  }) => {
    await page.goto(getHref(users[0].id))
    const region = page.getByRole('region', { name: 'Registros de ponto' })

    await expect(region).toHaveAttribute('tabindex', '0')
    await region.focus()
    await expect(region).toBeFocused()
    await expect(
      region.getByRole('table', { name: 'Registros de ponto' })
    ).toBeVisible()
  })

  test('Marks the punch records added by hand', async ({ page }) => {
    await page.goto(getHref(users[0].id))

    const table = page.getByRole('table', { name: 'Registros de ponto' })
    await expect(table.getByText('* Batida incluída manualmente')).toBeVisible()
    const row = table.getByRole('row').filter({ hasText: '15/10/2025' })
    await expect(
      row.getByRole('cell', {
        name: `23:00 (incluída: ${MANUAL_PUNCH_REASON})`
      })
    ).toBeVisible()

    await page.goto(getHref(users[1].id))

    await expect(
      page.getByRole('table', { name: 'Registros de ponto' })
    ).toBeVisible()
    await expect(page.getByText('* Batida incluída manualmente')).toHaveCount(0)
  })

  test('Shows the journey of each day', async ({ page }) => {
    await page.goto(getHref(users[5].id, JOURNEY_PERIOD))

    const rows = page
      .getByRole('table', { name: 'Registros de ponto' })
      .locator('tbody tr')
    const headers = page
      .getByRole('table', { name: 'Registros de ponto' })
      .getByRole('columnheader')
    // The lateness, the early leave and the compensation have no value in the period
    await expect(headers).toHaveText([
      'Data',
      'Batidas',
      'Esperado',
      'Trabalhado',
      'Falta',
      /^Extra/,
      'Ações'
    ])
    await expect(rows.nth(0)).toContainText('07/01/2024, domingo')
    await expect(rows.nth(0)).toContainText('Folga')
    const worked = rows.nth(1)
    await expect(worked).toContainText('08/01/2024, segunda-feira')
    await expect(worked.getByRole('listitem')).toHaveText(
      JOURNEY_PUNCH_TIMES.map(
        (time) => `${time}* (incluída: ${MANUAL_PUNCH_REASON})`
      )
    )
    await expect(worked.getByRole('cell', { name: '08:00' })).toBeVisible()
    await expect(worked.getByRole('cell', { name: '08:30' })).toBeVisible()
    await expect(worked.getByRole('cell', { name: '00:30' })).toBeVisible()
    const absent = rows.nth(2)
    await expect(absent).toContainText('09/01/2024, terça-feira')
    await expect(
      absent.getByRole('cell', { name: '08:00 No salário' })
    ).toBeVisible()
  })
})
