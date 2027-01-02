import { expect, type Page, test } from '@playwright/test'

import type { Holiday, User } from '@/infra/database/types'
import { holidayModel } from '@/models/holiday/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { userModel } from '@/models/user/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const FULL_DAY = ['08:00', '12:00', '14:00', '18:00']

let user: User
let adjusted: User
let holiday: Holiday
let optionalHoliday: Holiday

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[8]
  // The cycle starts on a Sunday, so its days follow the weekdays
  await orchestrator.assignShift({
    companyId,
    userId: user.id,
    startDate: '2035-08-05',
    days: [
      [],
      FULL_DAY,
      FULL_DAY,
      FULL_DAY,
      FULL_DAY,
      FULL_DAY,
      ['08:00', '12:00']
    ]
  })
  adjusted = users[9]
  await shiftAssignmentModel.saveAdjustment(
    { companyId, userId: adjusted.id, date: '2035-08-12', kind: 'off' },
    TEST_ACTOR
  )
  holiday = await holidayModel.create(
    {
      companyId,
      date: '2035-08-15',
      name: 'Feriado do calendário',
      scope: 'municipal',
      recurrence: 'once'
    },
    TEST_ACTOR
  )
  optionalHoliday = await holidayModel.create(
    {
      companyId,
      date: '2035-08-20',
      name: 'Facultativo do calendário',
      scope: 'municipal',
      recurrence: 'once',
      optional: 'true'
    },
    TEST_ACTOR
  )
})

test.afterAll(async () => {
  for (const { id, companyId } of [holiday, optionalHoliday]) {
    await holidayModel.remove({ id, companyId }, TEST_ACTOR)
  }
})

const openCalendar = async (page: Page): Promise<void> => {
  await page.goto(
    `/calendario?${new URLSearchParams({ mes: '2035-08', nome: user.name })}`
  )
  await page
    .getByRole('table', { name: 'Resumo do mês de cada funcionário' })
    .getByRole('link', { name: user.name })
    .click()
  await expect(page).toHaveURL(/funcionario=/)
}

const adjustDay = async (
  page: Page,
  day: number,
  choice: string
): Promise<void> => {
  await page
    .getByRole('button', { name: new RegExp(`^Ajustar o dia ${day}:`) })
    .click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('combobox', { name: 'Dia' }).click()
  await page.getByRole('option', { name: choice }).click()
  if (choice === 'Outra carga') {
    await sheet.getByLabel('Entrada 1').fill('09:00')
    await sheet.getByLabel('Saída 1').fill('13:00')
    await sheet.getByLabel('Entrada 2').fill('')
    await sheet.getByLabel('Saída 2').fill('')
  }
  await sheet.getByRole('button', { name: 'Salvar' }).click()
  await expect(
    page.getByText(`Dia ${day}/08/2035 salvo.`).first()
  ).toBeVisible()
  await expect(sheet).toBeHidden()
}

test.describe('Calendar', () => {
  test('Shows the days of the employee schedule in the month', async ({
    page
  }) => {
    await openCalendar(page)

    const summary = page
      .getByRole('region', { name: 'Resumo do mês' })
      .getByRole('definition')
    await expect(summary).toHaveText(['22', '0/4', '1', '0', '164:00'])
    const grid = page.getByRole('table', {
      name: `Dias do mês de ${user.name}`
    })
    await expect(grid.locator('tbody tr').first()).toContainText('Sem escala')
    await expect(
      grid.getByRole('button', {
        name: /^Ajustar o dia 15: Feriado do calendário,/
      })
    ).toBeVisible()
    await expect(
      grid.getByRole('button', {
        name: 'Ajustar o dia 20: Facultativo do calendário, ponto facultativo, 08:00–12:00, 14:00–18:00, carga 08:00'
      })
    ).toBeVisible()

    await page.getByRole('link', { name: 'Próximo mês' }).click()
    await expect(
      page.getByRole('heading', { name: 'Setembro de 2035' })
    ).toBeVisible()
    await expect(page).toHaveURL(/funcionario=/)

    // The list gives way to the employee picked, and comes back through the link
    await openCalendar(page)
    await page.getByRole('link', { name: 'Todos os funcionários' }).click()
    const row = page
      .getByRole('table', { name: 'Resumo do mês de cada funcionário' })
      .getByRole('row', { name: new RegExp(user.name) })
    await expect(row.locator('td')).toHaveText([
      /./,
      '22',
      '4',
      '1',
      '0',
      '164:00'
    ])
  })

  test('Adjusts a day and brings it back to the schedule', async ({ page }) => {
    await openCalendar(page)
    const summary = page
      .getByRole('region', { name: 'Resumo do mês' })
      .getByRole('definition')

    await adjustDay(page, 13, 'Folga')
    await expect(summary).toHaveText(['21', '0/5', '1', '1', '156:00'])
    await expect(
      page.getByRole('button', { name: 'Ajustar o dia 13: Folga (ajustado)' })
    ).toBeVisible()

    await adjustDay(page, 18, 'Outra carga')
    await expect(summary).toHaveText(['21', '0/5', '1', '2', '156:00'])
    await expect(
      page.getByRole('button', {
        name: 'Ajustar o dia 18: 09:00–13:00, carga 04:00 (ajustado)'
      })
    ).toBeVisible()

    await adjustDay(page, 13, 'Seguir a escala')
    await adjustDay(page, 18, 'Seguir a escala')
    await expect(summary).toHaveText(['22', '0/4', '1', '0', '164:00'])
  })

  test('Adjusts the day of many employees, leaving out who already has an adjustment', async ({
    page
  }) => {
    await openCalendar(page)
    await page.getByRole('button', { name: 'Ajustar vários' }).click()
    const sheet = page.getByRole('dialog', {
      name: 'Ajustar o dia de vários funcionários'
    })
    const employees = sheet.getByRole('group', { name: 'Funcionários' })
    // The sheet starts from the filters of the page
    await expect(employees.getByRole('checkbox')).toHaveCount(1)
    await employees.getByLabel('Nome').fill('')
    await employees.getByRole('button', { name: 'Filtrar' }).click()
    await employees.getByRole('button', { name: 'Desmarcar todos' }).click()
    await sheet.getByLabel('Data').fill('2035-08-12')
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    await expect(
      employees.getByText('Marque pelo menos um funcionário')
    ).toBeVisible()
    await expect(sheet.getByLabel('Data')).toHaveValue('12/08/2035')

    for (const { name } of [user, adjusted]) {
      await employees.getByRole('checkbox', { name }).check()
    }
    await sheet.getByRole('combobox', { name: 'Ajuste' }).click()
    await page.getByRole('option', { name: 'Outra carga' }).click()
    // The next day starts at 08:00
    await sheet.getByLabel('Entrada 1').fill('20:00')
    await sheet.getByLabel('Saída 1').fill('09:00')
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    const conflict = employees.getByText(/entram em conflito/)
    await expect(conflict).toContainText(user.name)
    await expect(conflict).toBeInViewport()
    await expect(
      employees.getByRole('checkbox', { name: user.name })
    ).toBeChecked()

    await sheet.getByLabel('Entrada 1').fill('08:00')
    await sheet.getByLabel('Saída 1').fill('13:00')
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    const preview = sheet.getByRole('group', { name: 'Prévia' })
    await expect(preview).toBeFocused()
    await expect(
      preview.getByText('1 funcionário recebe o ajuste e 1 fica de fora.')
    ).toBeVisible()
    await expect(
      preview.getByRole('listitem').filter({ hasText: adjusted.name })
    ).toHaveText(`${adjusted.name}: Já tem um ajuste nesse dia: Folga`)

    await sheet.getByRole('button', { name: 'Voltar' }).click()
    await expect(sheet.getByLabel('Entrada 1')).toHaveValue('08:00')
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()
    await expect(
      page.getByText('Dia ajustado para 1 funcionário, 1 ficou de fora!')
    ).toBeVisible()
    await expect(
      page.getByRole('button', {
        name: 'Ajustar o dia 12: 08:00–13:00, carga 05:00 (ajustado)'
      })
    ).toBeVisible()
  })
})
