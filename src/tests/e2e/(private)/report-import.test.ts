import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'

import { ADMIN_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { synchronizationModel } from '@/models/synchronization/model'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import {
  createEmployee,
  createReportFile,
  createReportRows
} from '@/tests/_utils/secullum-report'
import {
  startSynchronization,
  synchronizeDevice
} from '@/tests/_utils/synchronization'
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
  await deviceCredentialsModel.upsert(
    {
      model: DEFAULT_DEVICE_MODEL,
      companyId,
      ip: faker.internet.ipv4(),
      login: faker.internet.username(),
      password: faker.internet.password()
    },
    TEST_ACTOR
  )
  await startSynchronization(companyId)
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
  names = [linked.name, unlinked.name, IGNORED_NAME]
): Promise<void> => {
  const occurrences = [['01/10/2025', '13:00', 'I', motive]]
  const file = createReportFile(
    createReportRows({
      employees: names.map((name) =>
        createEmployee({ name, cpf: '', occurrences })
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
      .getByRole('option', { name: 'Escolher uma escala do app' })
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
    await expect(choice).toContainText('Criar com o horário do relatório')
    await choice.click()
    await page
      .getByRole('option', { name: 'Escolher uma escala do app' })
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
      page.getByText('Relatório importado com sucesso!')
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

  test('Applies the reason of a clock failure to the punches chosen in the step to check', async ({
    page
  }) => {
    const team = deviceUsers.slice(0, 6)
    const { companyId, admin } = await createCompany(team)
    await openImport(page, admin)
    await chooseReport(
      page,
      'Esquecimento',
      team.map(({ name }) => name)
    )
    await continueTo(page, 'Escalas')
    await continueTo(page, 'Batidas a conferir')

    const gap = page.getByRole('region', {
      name: '01/10/2025, das 12:00 às 17:02: 6 funcionários'
    })
    const reason = gap.getByRole('combobox', { name: 'Motivo das batidas' })
    await expect(reason).toContainText('Manter o motivo original')
    await reason.click()
    await page.getByRole('option', { name: 'Falta de energia' }).click()
    await gap.getByText('Escolher quais batidas recebem o motivo').click()
    const kept = gap.getByRole('checkbox', { name: linked.name })
    await kept.click()
    await expect(kept).not.toBeChecked()

    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(
      page.getByRole('heading', { name: 'Revisão', exact: true })
    ).toBeFocused()
    await page.getByRole('button', { name: 'Voltar' }).click()
    await expect(reason).toContainText('Falta de energia')
    await expect(kept).not.toBeChecked()
    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(
      page.getByText('6 batidas incluídas, 5 com o motivo que você escolheu')
    ).toBeVisible()
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(
      page.getByText('Relatório importado com sucesso!')
    ).toBeVisible()

    const records = await punchRecordModel.findMany({ companyId })
    expect(
      records.filter((record) => record.reason === 'Falta de energia')
    ).toHaveLength(5)
    expect(records.find((record) => record.pis === linked.pis)?.reason).toBe(
      'Esquecimento'
    )
  })

  test('Drops the choice of a solved item and asks to check a new one when the data changes', async ({
    page
  }) => {
    const team = deviceUsers.slice(0, 6)
    const { companyId, admin } = await createCompany(team)
    // Alone on the day after the report's punches, so the day is incomplete
    const lone = await punchRecordModel.createNonExistentInAfd({
      companyId,
      pis: linked.pis,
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
    await continueTo(page, 'Batidas a conferir')
    await page.getByRole('combobox', { name: 'Motivo das batidas' }).click()
    await page.getByRole('option', { name: 'Falta de energia' }).click()
    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(
      page.getByText('6 batidas incluídas, 6 com o motivo que você escolheu')
    ).toBeVisible()

    // The clock turns out to have worked at 13:00, and another day is incomplete now
    await punchRecordModel.delete(lone.id)
    const { currentDeviceId } =
      await synchronizationModel.findDevices(companyId)
    for (const day of ['01T13:00', '06T08:00']) {
      await punchRecordModel.createManyExistentsInAfd([
        {
          companyId,
          pis: unlinked.pis,
          datetime: new Date(`2025-10-${day}:00Z`),
          afdDatetime: new Date(`2025-10-${day}:00Z`),
          nsr: Number(day.slice(0, 2)),
          deviceId: currentDeviceId!,
          registrationType: '3',
          hexadecimalCheckDigit: '0000'
        }
      ])
    }
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(page.getByText('Nada foi importado')).toBeVisible()
    await page.getByRole('button', { name: 'Revisar de novo' }).click()

    await expect(
      page.getByRole('heading', { name: 'Batidas a conferir' })
    ).toBeFocused()
    await expect(page.getByText('06/10/2025').first()).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Possíveis falhas do relógio' })
    ).toBeHidden()
    await page.getByRole('button', { name: 'Revisar' }).click()
    await expect(page.getByText('5 batidas incluídas')).toBeVisible()
    await expect(page.getByText('que você escolheu')).toBeHidden()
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
      .getByRole('option', { name: 'Escolher uma escala do app' })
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
      .getByRole('option', { name: 'Criar com o horário do relatório' })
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
      page.getByText('Relatório importado com sucesso!')
    ).toBeVisible()
    expect(await findStartDates(companyId, linkedId)).toEqual(['2025-10-01'])
  })
})
