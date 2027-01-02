import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { userModel } from '@/models/user/model'
import { isInactiveUser } from '@/models/user/utils'
import { vacationPlanModel } from '@/models/vacation-plan/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const PERIOD = { inicio: '2025-10-01', fim: '2025-10-31' }

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[4]
})

test.describe.configure({ mode: 'serial' })

test.describe('Justifications', () => {
  test('Adds, edits and removes the justification types', async ({ page }) => {
    await page.goto('/tipos-de-justificativa')
    const table = page.getByRole('table', { name: 'Tipos de justificativa' })
    await expect(table.locator('tbody tr th > span:first-child')).toHaveText([
      'Abono',
      'Atestado médico',
      'Ausência legal',
      'Benefício do INSS',
      'Compensação',
      'Declaração de comparecimento',
      'Falta justificada',
      'Férias',
      'Licença',
      'Licença não remunerada',
      'Suspensão disciplinar'
    ])

    for (const { name, effect } of [
      { name: 'Declaração', effect: 'Abona' },
      { name: 'Folga', effect: 'Desconta do banco de horas' }
    ]) {
      await page.getByRole('button', { name: 'Cadastrar tipo' }).click()
      const sheet = page.getByRole('dialog', { name: 'Cadastrar tipo' })
      await sheet.getByLabel('Nome').fill(name)
      await sheet.getByRole('combobox', { name: 'Efeito', exact: true }).click()
      await page.getByRole('option', { name: effect }).click()
      await sheet.getByRole('button', { name: 'Salvar' }).click()
      await expect(sheet).toBeHidden()
    }

    await page.getByRole('button', { name: 'Cadastrar tipo' }).click()
    const createSheet = page.getByRole('dialog', { name: 'Cadastrar tipo' })
    await createSheet.getByLabel('Nome').fill('FOLGA')
    await createSheet
      .getByRole('combobox', { name: 'Efeito', exact: true })
      .click()
    await page.getByRole('option', { name: 'Abona' }).click()
    const countsAsAbsence = createSheet.getByRole('checkbox', {
      name: 'Conta como ausência no absenteísmo'
    })
    await countsAsAbsence.click()
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      createSheet.getByText('Já existe um tipo com esse nome')
    ).toBeVisible()
    await expect(createSheet.getByLabel('Nome')).toBeFocused()
    await expect(countsAsAbsence).toBeChecked()
    await createSheet.getByRole('button', { name: 'Cancelar' }).click()

    await page
      .getByRole('button', { name: 'Editar Declaração', exact: true })
      .click()
    const editSheet = page.getByRole('dialog', { name: 'Editar tipo' })
    await editSheet.getByLabel('Nome').fill('Declaração de horas')
    await editSheet
      .getByLabel('Descrição')
      .fill('Horas na Justiça como testemunha.')
    await editSheet.getByRole('combobox', { name: 'Efeito nas férias' }).click()
    await page.getByRole('option', { name: 'Licença remunerada' }).click()
    await editSheet
      .getByRole('checkbox', { name: 'Conta como ausência no absenteísmo' })
      .click()
    await editSheet
      .getByRole('checkbox', { name: 'Liberado para solicitação' })
      .click()
    await editSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(editSheet).toBeHidden()
    await expect(
      table.getByRole('row', { name: 'Declaração de horas' }).locator('th, td')
    ).toHaveText([
      'Declaração de horasHoras na Justiça como testemunha.',
      'AbonaFérias: licença remunerada',
      'Conta como ausência',
      'Liberado',
      ''
    ])

    await page.getByRole('button', { name: 'Remover Folga' }).click()
    const dialog = page.getByRole('alertdialog', {
      name: 'Remover tipo de justificativa?'
    })
    await dialog.getByRole('button', { name: 'Remover' }).click()
    await expect(dialog).toBeHidden()
    await expect(
      page.getByText('Tipo de justificativa removido com sucesso!')
    ).toBeVisible()
    await expect(table.locator('tbody tr')).toHaveCount(12)
  })

  test('Justifies, edits and removes the absence of a day', async ({
    page
  }) => {
    await page.goto(
      `/registros-de-ponto?${new URLSearchParams({ funcionario: user.id, ...PERIOD })}`
    )
    const table = page.getByRole('table', { name: 'Registros de ponto' })
    const getJustificationCell = (date: string) =>
      table.getByRole('row').filter({ hasText: date }).getByRole('cell').nth(-2)

    await page.getByRole('button', { name: 'Ações de 06/10/2025' }).click()
    await page.getByRole('menuitem', { name: 'Justificar' }).click()
    const createSheet = page.getByRole('dialog', {
      name: 'Justificar ausência'
    })
    await expect(createSheet.getByLabel('Data inicial')).toHaveValue(
      '06/10/2025'
    )
    await createSheet.getByRole('combobox', { name: 'Tipo' }).click()
    await page.getByRole('option', { name: 'Declaração de horas' }).click()
    await createSheet.getByLabel('Data final').fill('2025-10-08')
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(createSheet).toBeHidden()
    await expect(
      page.getByRole('button', { name: 'Ações de 06/10/2025' })
    ).toBeFocused()
    for (const date of ['06/10/2025', '07/10/2025', '08/10/2025']) {
      await expect(getJustificationCell(date)).toHaveAccessibleName(
        'Declaração de horas, 06/10/2025 a 08/10/2025'
      )
    }
    await expect(getJustificationCell('09/10/2025')).toHaveText('')

    await page.getByRole('button', { name: 'Ações de 08/10/2025' }).click()
    await page.getByRole('menuitem', { name: 'Justificar' }).click()
    await createSheet.getByRole('combobox', { name: 'Tipo' }).click()
    await page.getByRole('option', { name: 'Declaração de horas' }).click()
    await createSheet.getByRole('checkbox', { name: 'Só parte do dia' }).click()
    await createSheet.getByLabel('Horário de início').fill('14:00')
    await createSheet.getByLabel('Horário de fim').fill('15:40')
    await createSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(
      createSheet.getByText(
        'Já existe uma justificativa nesse período: Declaração de horas (06/10/2025)'
      )
    ).toBeVisible()
    await expect(createSheet.getByLabel('Horário de fim')).toHaveValue('15:40')
    await createSheet.getByRole('button', { name: 'Cancelar' }).click()

    await page.getByRole('button', { name: 'Ações de 07/10/2025' }).click()
    await page
      .getByRole('menuitem', { name: 'Editar Declaração de horas' })
      .click()
    const editSheet = page.getByRole('dialog', {
      name: 'Editar justificativa'
    })
    await editSheet.getByLabel('Data final').fill('2025-10-06')
    await editSheet.getByRole('checkbox', { name: 'Só parte do dia' }).click()
    await editSheet.getByLabel('Horário de início').fill('14:00')
    await editSheet.getByLabel('Horário de fim').fill('15:40')
    await editSheet.getByLabel('Observação').fill('Testemunha em audiência')
    await editSheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(editSheet).toBeHidden()
    const label =
      'Declaração de horas, 06/10/2025, 14:00–15:40, Testemunha em audiência'
    await expect(getJustificationCell('06/10/2025')).toHaveAccessibleName(label)
    await expect(
      getJustificationCell('06/10/2025').getByTitle(label)
    ).toHaveText('Declaração de horas 14:00–15:40')
    await expect(getJustificationCell('07/10/2025')).toHaveText('')

    await page.goto('/tipos-de-justificativa')
    await page
      .getByRole('button', { name: 'Remover Declaração de horas', exact: true })
      .click()
    await page
      .getByRole('alertdialog', { name: 'Remover tipo de justificativa?' })
      .getByRole('button', { name: 'Remover' })
      .click()
    await expect(
      page.getByText(
        'O tipo Declaração de horas está em uso em justificativas.'
      )
    ).toBeVisible()
    await page.goBack()

    await page.getByRole('button', { name: 'Ações de 06/10/2025' }).click()
    await page
      .getByRole('menuitem', {
        name: 'Remover Declaração de horas 14:00–15:40'
      })
      .click()
    const dialog = page.getByRole('alertdialog', {
      name: 'Remover justificativa?'
    })
    await dialog.getByRole('button', { name: 'Remover' }).click()
    await expect(dialog).toBeHidden()
    await expect(
      page.getByText('Justificativa removida com sucesso!')
    ).toBeVisible()
    await expect(getJustificationCell('06/10/2025')).toHaveText('')
  })

  test('Registers a planned vacation as a justification', async ({ page }) => {
    await userModel.updateMany([
      { id: user.id, admissionDate: dayjs('2029-03-01').toDate() }
    ])
    await vacationPlanModel.create({
      companyId: user.companyId,
      userId: user.id,
      acquisitionStart: '2029-03-01',
      startDate: '2030-07-08',
      endDate: '2030-07-31'
    })
    await page.goto('/ferias?ano=2030')
    const row = page
      .getByRole('table', { name: 'Planejamento das férias de 2030' })
      .getByRole('row', { name: user.name })
    const label = `de ${user.name} de 08/07/2030 a 31/07/2030`

    await row
      .getByRole('button', { name: `Registrar as férias ${label}` })
      .click()
    const sheet = page.getByRole('dialog', { name: 'Registrar férias' })
    await sheet.getByRole('combobox', { name: 'Tipo de justificativa' }).click()
    await page.getByRole('option', { name: 'Declaração de horas' }).click()
    await sheet.getByRole('button', { name: 'Registrar' }).click()
    await expect(sheet).toBeHidden()
    await expect(row.getByRole('cell').nth(5)).toHaveText(
      '08/07/2030 a 31/07/2030 (24 dias)Registradas (Declaração de horas)'
    )
    for (const name of [
      `Registrar as férias ${label}`,
      `Editar as férias ${label}`,
      `Remover as férias ${label}`
    ]) {
      await expect(row.getByRole('button', { name })).toBeHidden()
    }
    await expect(
      page.getByRole('button', {
        name: `Planejar as férias de ${user.name} do período aquisitivo de 01/03/2029 a 28/02/2030`
      })
    ).toBeFocused()

    await page.goto(
      `/registros-de-ponto?${new URLSearchParams({ funcionario: user.id, inicio: '2030-07-01', fim: '2030-07-31' })}`
    )
    await expect(
      page
        .getByRole('table', { name: 'Registros de ponto' })
        .getByRole('row')
        .filter({ hasText: '08/07/2030' })
        .getByRole('cell')
        .nth(-2)
    ).toHaveAccessibleName('Declaração de horas, 08/07/2030 a 31/07/2030')
  })

  test('Justifies the same day for several employees, leaving out who already has a justification', async ({
    page
  }) => {
    const companyId = await orchestrator.findMockedCompanyId()
    const users = await userModel.findManyByCompanyId(companyId)
    const [justified, other] = users.filter(
      (item) => item.id !== user.id && !isInactiveUser(item)
    )
    const types = await justificationTypeModel.findManyByCompanyId(companyId)
    await justificationModel.create(
      {
        companyId,
        userId: justified.id,
        typeId: types.find(({ name }) => name === 'Atestado médico')!.id,
        startDate: '2031-02-17',
        endDate: '2031-02-17'
      },
      TEST_ACTOR
    )

    await page.goto('/registros-de-ponto')
    await page.getByRole('button', { name: 'Justificar vários' }).click()
    const sheet = page.getByRole('dialog', {
      name: 'Justificar vários funcionários'
    })
    const employees = sheet.getByRole('group', { name: 'Funcionários' })
    await employees.getByRole('button', { name: 'Desmarcar todos' }).click()
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    await expect(
      sheet.getByText('Marque pelo menos um funcionário')
    ).toBeVisible()

    await employees.getByLabel('Nome').fill(user.name)
    await employees.getByRole('button', { name: 'Filtrar' }).click()
    await expect(employees.getByRole('checkbox')).toHaveCount(1)
    await expect(
      employees.getByRole('checkbox', { name: user.name })
    ).toBeChecked()
    await employees.getByLabel('Nome').fill('')
    await employees.getByRole('button', { name: 'Filtrar' }).click()
    await employees.getByRole('button', { name: 'Desmarcar todos' }).click()
    for (const { name } of [user, justified]) {
      await employees.getByRole('checkbox', { name }).check()
    }
    await expect(employees.getByText(/^2 de \d+ marcados$/)).toBeVisible()

    await sheet.getByRole('combobox', { name: 'Tipo' }).click()
    await page.getByRole('option', { name: 'Abono' }).click()
    await sheet.getByLabel('Data inicial').fill('2031-02-17')
    await sheet.getByLabel('Data final').fill('2031-02-17')
    await sheet.getByLabel('Observação').fill('Inventário')
    await sheet.getByRole('button', { name: 'Ver prévia' }).click()
    const preview = sheet.getByRole('group', { name: 'Prévia' })
    await expect(preview).toBeFocused()
    await expect(
      preview.getByText(
        '1 funcionário recebe a justificativa e 1 fica de fora.'
      )
    ).toBeVisible()
    await expect(
      preview.getByRole('listitem').filter({ hasText: justified.name })
    ).toHaveText(
      `${justified.name}: Já tem uma justificativa nessas datas: Atestado médico (17/02/2031)`
    )
    await expect(
      preview.getByRole('listitem').filter({ hasText: other.name })
    ).toHaveCount(0)

    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect(sheet).toBeHidden()
    await expect(
      page.getByText('Justificativa salva para 1 funcionário, 1 ficou de fora!')
    ).toBeVisible()

    await page.goto(
      `/registros-de-ponto?${new URLSearchParams({ funcionario: user.id, inicio: '2031-02-17', fim: '2031-02-17' })}`
    )
    await expect(
      page
        .getByRole('table', { name: 'Registros de ponto' })
        .getByRole('row')
        .filter({ hasText: '17/02/2031' })
        .getByRole('cell')
        .nth(-2)
    ).toHaveAccessibleName('Abono, 17/02/2031, Inventário')
  })
})
