import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'

import { dayjs } from '@/infra/dayjs'
import { ADMIN_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { deviceModel } from '@/models/device/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import { openDisclosures } from '@/tests/_utils/e2e-disclosures'
import {
  createDayRow,
  createEmployee,
  createReportFile,
  createReportRows
} from '@/tests/_utils/secullum-report'
import { synchronizeDevice } from '@/tests/_utils/synchronization'
import orchestrator from '@/tests/orchestrator'

const [linked, unlinked] = deviceUsers

const IGNORED_NAME = 'Not on the device'

const PATTERN_NAME = 'Registered by hand'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

const createPattern = async (
  companyId: string,
  name: string
): Promise<{ id: string }> =>
  await shiftPatternModel.create(
    {
      companyId,
      name,
      kind: 'weekly',
      startDate: '2025-01-01',
      cycleLength: 7,
      ...Object.fromEntries(
        [1, 2].flatMap((day) => [
          [`day${day}Entry1`, '08:00'],
          [`day${day}Exit1`, '12:00']
        ])
      )
    },
    TEST_ACTOR
  )

// A company of its own for each test, since the import changes the employees
const createCompany = async (
  deviceEmployees = [linked, unlinked]
): Promise<{
  companyId: string
  linkedId: string
  unlinkedId: string
  admin: { name: string; email: string; password: string }
}> => {
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await orchestrator.registerDevice({ companyId })
  await synchronizeDevice({ companyId, users: deviceEmployees })
  const users = await userModel.findManyByCompanyId(companyId)
  const findId = (name: string): string =>
    users.find((user) => user.name === name)!.id
  const shiftPattern = await createPattern(companyId, PATTERN_NAME)
  await shiftAssignmentModel.create(
    {
      companyId,
      userId: findId(linked.name),
      shiftPatternId: shiftPattern.id,
      startDate: '2025-11-01'
    },
    TEST_ACTOR
  )
  const admin = {
    name: faker.person.fullName(),
    email: faker.internet.email().toLowerCase(),
    password: faker.internet.password({ length: 12 })
  }
  await orchestrator.createMember({ ...admin, companyId, role: ADMIN_ROLE })
  return {
    companyId,
    linkedId: findId(linked.name),
    unlinkedId: findId(unlinked.name),
    admin
  }
}

const openImport = async (
  page: Page,
  admin: { email: string; password: string }
): Promise<void> => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel')
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(admin.email)
  await panel.getByLabel('Senha', { exact: true }).fill(admin.password)
  await panel.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/configuracoes')
  await page.goto('/configuracoes/importacao')
}

const chooseReport = async (
  page: Page,
  motive: string,
  names = [linked.name, unlinked.name, IGNORED_NAME],
  days = createEmployee().days
): Promise<void> => {
  const occurrences = [['01/10/2025', '13:00', 'I', motive]]
  const file = createReportFile(
    createReportRows({
      employees: names.map((name) =>
        createEmployee({ name, cpf: '', occurrences, days })
      )
    })
  )
  const fileChooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Escolher relatório' }).click()
  const chooser = await fileChooser
  await chooser.setFiles({
    name: file.name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer())
  })
  await expect(page.getByText('01/10/2025 a 31/10/2025')).toBeVisible()
}

const findStartDates = async (
  companyId: string,
  userId: string
): Promise<string[]> => {
  const links = await shiftAssignmentModel.findManyByUserId({
    companyId,
    userId
  })
  return links.map(({ startDate }) => startDate)
}

const continueTo = async (page: Page, title: string): Promise<void> => {
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(
    page.getByRole('heading', { name: title, exact: true })
  ).toBeFocused()
  // The groups with nothing to check start closed
  if (title === 'Escalas') await openDisclosures(page.locator('main'))
}

test.describe('Report import', () => {
  test('Goes through the steps, keeping the choices on the way back and saving only at the end', async ({
    page
  }) => {
    const { companyId, linkedId, unlinkedId, admin } = await createCompany()
    await openImport(page, admin)

    await chooseReport(page, 'Bateu errado')
    await expect(page.getByText(IGNORED_NAME)).toBeVisible()

    await continueTo(page, 'Cadastros')
    await page.getByRole('button', { name: 'Continuar' }).click()
    const motive = page.getByRole('combobox', { name: 'Bateu errado' })
    await expect(motive).toBeFocused()
    await motive.click()
    await page.getByRole('option', { name: 'Horário corrigido' }).click()

    await continueTo(page, 'Escalas')
    const current = page.getByRole('region', { name: 'Grupo 1' })
    await expect(
      current.getByRole('combobox', { name: 'Escala do grupo' })
    ).toContainText('Manter a escala atual')
    // An employee apart from the group, whose missing pattern opens the group again
    const employees = current.getByRole('button', {
      name: 'Funcionários do grupo 1'
    })
    await employees.click()
    const own = current.getByRole('combobox', { name: linked.name })
    await own.click()
    await page
      .getByRole('option', { name: 'Escolher uma escala cadastrada' })
      .click()
    await employees.click()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(
      current
        .getByRole('group', { name: linked.name })
        .getByRole('combobox', { name: 'Escala', exact: true })
    ).toBeFocused()
    await own.click()
    await page
      .getByRole('option', { name: 'Seguir a escolha do grupo' })
      .click()

    const without = page.getByRole('region', { name: 'Grupo 2' })
    const choice = without.getByRole('combobox', { name: 'Escala do grupo' })
    await expect(choice).toContainText('Usar o horário do relatório')
    await choice.click()
    await page
      .getByRole('option', { name: 'Escolher uma escala cadastrada' })
      .click()
    await page.getByRole('button', { name: 'Continuar' }).click()
    const pattern = without
      .getByRole('combobox', { name: 'Escala', exact: true })
      .first()
    await expect(pattern).toBeFocused()
    await pattern.click()
    await page.getByRole('option', { name: PATTERN_NAME }).click()
    await without.getByLabel('Início').fill('2025-10-13')
    await without.getByRole('checkbox', { name: 'Terça' }).click()

    await page.getByRole('button', { name: '2. Cadastros' }).click()
    await expect(motive).toContainText('Horário corrigido')
    await continueTo(page, 'Escalas')
    await expect(pattern).toContainText(PATTERN_NAME)

    await continueTo(page, 'Revisão')
    await expect(page.getByText('2 batidas incluídas')).toBeVisible()
    await expect(
      page.getByText('1 funcionário recebe uma escala')
    ).toBeVisible()
    expect(await punchRecordModel.findMany({ companyId })).toEqual([])
    expect(await findStartDates(companyId, unlinkedId)).toEqual([])

    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Relatório importado' })
    ).toBeVisible()

    const records = await punchRecordModel.findMany({ companyId })
    expect(records.map(({ reason }) => reason)).toEqual([
      'Horário corrigido',
      'Horário corrigido'
    ])
    expect(await findStartDates(companyId, linkedId)).toEqual(['2025-11-01'])
    const [link] = await shiftAssignmentModel.findManyByUserId({
      companyId,
      userId: unlinkedId
    })
    expect(link).toMatchObject({ startDate: '2025-10-13', daysOff: [2] })
  })

  test('Fills the past with a schedule suggested by the punches and one of the app', async ({
    page
  }) => {
    const { companyId, unlinkedId, admin } = await createCompany()
    await openImport(page, admin)
    const dates = Array.from({ length: 31 }, (_, index) =>
      dayjs('2025-10-01').add(index, 'day')
    ).filter((date) => date.day() !== 0)
    await chooseReport(
      page,
      'Bateu errado',
      [unlinked.name],
      dates.map((date, index) => [
        `${date.format('DD/MM/YY')} - dia`,
        '9:00',
        '12:00',
        index === 0 ? '13:00*' : '13:00',
        '17:00'
      ])
    )
    await continueTo(page, 'Cadastros')
    await page.getByRole('button', { name: 'Continuar' }).click()
    const motive = page.getByRole('combobox', { name: 'Bateu errado' })
    await expect(motive).toBeFocused()
    await motive.click()
    await page.getByRole('option', { name: 'Horário corrigido' }).click()
    await continueTo(page, 'Escalas')

    await page.getByRole('button', { name: 'Funcionários do grupo 1' }).click()
    const employee = page.getByRole('group', {
      name: unlinked.name,
      exact: true
    })
    await employee.getByRole('button', { name: /^Descartar/ }).click()
    await expect(employee.getByRole('button', { name: /^Usar/ })).toHaveCount(0)
    await employee
      .getByRole('button', { name: 'Mostrar 1 sugestão descartada' })
      .click()
    await employee.getByRole('button', { name: /^Usar/ }).click()
    await expect(
      employee.getByRole('combobox', { name: unlinked.name })
    ).toContainText('Definir por períodos')

    const first = employee.getByRole('group', { name: 'Período 1' })
    await first.getByLabel('Fim').fill('2025-10-19')
    await employee.getByRole('button', { name: 'Adicionar período' }).click()
    const second = employee.getByRole('group', { name: 'Período 2' })
    await second.getByRole('combobox', { name: 'Escala' }).click()
    await page.getByRole('option', { name: PATTERN_NAME }).click()
    await second.getByLabel('Início').fill('2025-10-19')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(second.getByLabel('Início')).toBeFocused()
    await expect(
      second.getByText('O período começa dentro de outro')
    ).toBeVisible()
    await second.getByLabel('Início').fill('2025-10-20')

    await continueTo(page, 'Revisão')
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Relatório importado' })
    ).toBeVisible()

    const links = await shiftAssignmentModel.findManyByUserId({
      companyId,
      userId: unlinkedId
    })
    expect(
      links
        .map(({ startDate, endDate }) => ({ startDate, endDate }))
        .toSorted((a, b) => a.startDate.localeCompare(b.startDate))
    ).toEqual([
      { startDate: '2025-10-01', endDate: '2025-10-19' },
      { startDate: '2025-10-20', endDate: null }
    ])
  })

  test('Applies the reason of a clock failure to the punches chosen in the step to check', async ({
    page
  }) => {
    const team = deviceUsers.slice(0, 6)
    const { companyId, linkedId, admin } = await createCompany(team)
    await openImport(page, admin)
    await chooseReport(
      page,
      'Esquecimento',
      team.map(({ name }) => name)
    )
    await continueTo(page, 'Escalas')
    await continueTo(page, 'Batidas e justificativas a conferir')

    const gap = page.getByRole('region', {
      name: '01/10/2025, das 12:00 às 17:02: 6 funcionários'
    })
    const reason = gap.getByRole('combobox', { name: 'Motivo das batidas' })
    await expect(reason).toContainText('Manter o motivo original')
    await reason.click()
    await page
      .getByRole('option', { name: 'Problema no relógio de ponto' })
      .click()
    await gap.getByText('Escolher quais batidas recebem o motivo').click()
    const kept = gap.getByRole('checkbox', { name: linked.name })
    await kept.click()
    await expect(kept).not.toBeChecked()

    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(
      page.getByRole('heading', { name: 'Revisão', exact: true })
    ).toBeFocused()
    await page.getByRole('button', { name: 'Voltar' }).click()
    await expect(reason).toContainText('Problema no relógio de ponto')
    await expect(kept).not.toBeChecked()
    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(
      page.getByText('6 batidas incluídas, 5 com o motivo que você escolheu')
    ).toBeVisible()
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Relatório importado' })
    ).toBeVisible()

    const records = await punchRecordModel.findMany({ companyId })
    expect(
      records.filter(
        (record) => record.reason === 'Problema no relógio de ponto'
      )
    ).toHaveLength(5)
    expect(records.find((record) => record.userId === linkedId)?.reason).toBe(
      'Esquecimento'
    )
  })

  test('Drops the choice of a solved item and asks to check a new one when the data changes', async ({
    page
  }) => {
    const team = deviceUsers.slice(0, 6)
    const { companyId, linkedId, unlinkedId, admin } = await createCompany(team)
    // Alone on the day after the report's punches, so the day is incomplete
    const lone = await punchRecordModel.createNonExistentInAfd({
      companyId,
      userId: linkedId,
      datetime: new Date('2025-10-03T08:00:00Z'),
      reason: 'Esquecimento'
    })
    await openImport(page, admin)
    await chooseReport(
      page,
      'Esquecimento',
      team.map(({ name }) => name)
    )
    await continueTo(page, 'Escalas')
    await continueTo(page, 'Batidas e justificativas a conferir')
    await page.getByRole('combobox', { name: 'Motivo das batidas' }).click()
    await page
      .getByRole('option', { name: 'Problema no relógio de ponto' })
      .click()
    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(
      page.getByText('6 batidas incluídas, 6 com o motivo que você escolheu')
    ).toBeVisible()

    // The clock turns out to have worked at 13:00, and another day is incomplete now
    await punchRecordModel.delete(lone.id)
    const [device] = await deviceModel.findActive(companyId)
    for (const day of ['01T13:00', '06T08:00']) {
      await punchRecordModel.createManyExistentsInAfd([
        {
          companyId,
          userId: unlinkedId,
          datetime: new Date(`2025-10-${day}:00Z`),
          afdDatetime: new Date(`2025-10-${day}:00Z`),
          nsr: Number(day.slice(0, 2)),
          deviceId: device.id,
          registrationType: '3',
          hexadecimalCheckDigit: '0000'
        }
      ])
    }
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(page.getByText('Nada foi importado')).toBeVisible()
    await page.getByRole('button', { name: 'Revisar de novo' }).click()

    await expect(
      page.getByRole('heading', { name: 'Batidas e justificativas a conferir' })
    ).toBeFocused()
    await expect(page.getByText('06/10/2025').first()).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Possíveis falhas do relógio' })
    ).toBeHidden()
    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(page.getByText('5 batidas incluídas')).toBeVisible()
    await expect(page.getByText('que você escolheu')).toBeHidden()
  })

  test('Corrects the times an earlier import read from the report, except the ones left out', async ({
    page
  }) => {
    const { companyId, unlinkedId, admin } = await createCompany()
    const pattern = await shiftPatternModel.create(
      {
        companyId,
        name: 'Two shifts',
        kind: 'weekly',
        startDate: '2025-01-01',
        cycleLength: 7,
        ...Object.fromEntries(
          [1, 2, 3, 4, 5].flatMap((day) => [
            [`day${day}Entry1`, '08:00'],
            [`day${day}Exit1`, '12:00'],
            [`day${day}Entry2`, '14:00'],
            [`day${day}Exit2`, '17:20']
          ])
        )
      },
      TEST_ACTOR
    )
    await shiftAssignmentModel.create(
      {
        companyId,
        userId: unlinkedId,
        shiftPatternId: pattern.id,
        startDate: '2025-10-01'
      },
      TEST_ACTOR
    )
    const type = await justificationTypeModel.create({
      companyId,
      name: 'BANCO',
      effect: 'deduct'
    })
    for (const date of ['2025-10-08', '2025-10-09']) {
      await justificationModel.create(
        {
          companyId,
          userId: unlinkedId,
          typeId: type.id,
          startDate: date,
          endDate: date,
          startTime: '13:00',
          endTime: '16:20'
        },
        TEST_ACTOR
      )
    }
    const shift = { 'Ent. 2': 'BANCO', 'Saí. 2': 'BANCO' }

    await openImport(page, admin)
    await chooseReport(
      page,
      'Esquecimento',
      [unlinked.name],
      [
        createDayRow('08/10/25 - qua', shift),
        createDayRow('09/10/25 - qui', shift)
      ]
    )
    await continueTo(page, 'Escalas')
    await continueTo(page, 'Batidas e justificativas a conferir')
    const corrections = page.getByRole('region', {
      name: 'Justificativas com o horário corrigido'
    })
    await expect(
      corrections.getByText('de 13:00 às 16:20 para 14:00 às 17:20')
    ).not.toHaveCount(0)
    await corrections.getByRole('checkbox', { name: /09\/10\/2025/ }).click()

    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(
      page.getByText(
        '1 justificativa corrigida, com o horário da escala do dia'
      )
    ).toBeVisible()
    await expect(page.getByText('1 correção deixada de fora')).toBeVisible()
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Relatório importado' })
    ).toBeVisible()

    const saved = await justificationModel.findManyInPeriod({
      userId: unlinkedId,
      initialDate: '2025-10-01',
      finalDate: '2025-10-31'
    })
    expect(saved.map(({ startTime, endTime }) => [startTime, endTime])).toEqual(
      [
        [840, 1040],
        [780, 980]
      ]
    )
  })

  test('Goes back to the schedules when the chosen pattern is removed after the review', async ({
    page
  }) => {
    const { companyId, linkedId, admin } = await createCompany()
    const spare = await createPattern(companyId, 'Spare')
    await openImport(page, admin)
    await chooseReport(page, 'Esquecimento')
    await continueTo(page, 'Escalas')
    const group = page.getByRole('region', { name: 'Grupo 1' })
    await group.getByRole('combobox', { name: 'Escala do grupo' }).click()
    await page
      .getByRole('option', { name: 'Escolher uma escala cadastrada' })
      .click()
    const pattern = group
      .getByRole('combobox', { name: 'Escala', exact: true })
      .first()
    await pattern.click()
    await page.getByRole('option', { name: 'Spare' }).click()
    await continueTo(page, 'Revisão')

    await shiftPatternModel.remove({ id: spare.id, companyId }, TEST_ACTOR)
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(page.getByText('Nada foi importado')).toBeVisible()
    await page.getByRole('button', { name: 'Revisar de novo' }).click()

    await expect(pattern).toBeFocused()
    await expect(pattern).toHaveAccessibleDescription(
      'A escala não foi encontrada'
    )
    expect(await findStartDates(companyId, linkedId)).toEqual(['2025-11-01'])
  })

  test('Asks for a new review when the data changes before the confirmation', async ({
    page
  }) => {
    const { companyId, linkedId, admin } = await createCompany()
    await openImport(page, admin)
    await chooseReport(page, 'Esquecimento')
    await continueTo(page, 'Escalas')
    const group = page.getByRole('region', { name: 'Grupo 1' })
    await group.getByRole('combobox', { name: 'Escala do grupo' }).click()
    await page
      .getByRole('option', { name: 'Usar o horário do relatório' })
      .click()
    await expect(group.getByText('1 vínculo será removido')).toBeVisible()
    await continueTo(page, 'Revisão')

    const [link] = await shiftAssignmentModel.findManyByUserId({
      companyId,
      userId: linkedId
    })
    await shiftAssignmentModel.remove({ id: link.id, companyId }, TEST_ACTOR)
    await page.getByRole('button', { name: 'Importar', exact: true }).click()

    await expect(page.getByText('Nada foi importado')).toBeVisible()
    expect(await findStartDates(companyId, linkedId)).toEqual([])

    await page.getByRole('button', { name: 'Revisar de novo' }).click()
    await expect(
      page.getByRole('heading', { name: 'Revisão', exact: true })
    ).toBeFocused()
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Relatório importado' })
    ).toBeVisible()
    expect(await findStartDates(companyId, linkedId)).toEqual(['2025-10-01'])
  })
})
