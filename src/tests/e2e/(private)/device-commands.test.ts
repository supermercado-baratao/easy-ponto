import { faker } from '@faker-js/faker'
import { expect, type Page, test } from '@playwright/test'
import { PIS } from 'validation-br/pis-pasep'

import { OWNER_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import { userModel } from '@/models/user/model'
import { deviceRepository } from '@/repositories/device-repository'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

// Not 127.0.0.1, where the simulated clock of the interface review (`review:clock`) may be answering
const UNREACHABLE_IP = '127.0.0.2'
const owner = {
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
}

let companyId: string
let deviceId: string

const UNREACHABLE = 'O relógio de ponto não foi encontrado na rede.'

test.beforeAll(async () => {
  // Another company, so the mocked employee list stays as the other tests expect it
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  // Nothing listens on the HTTPS port of the test machine, so the connection is refused at once. Without
  // Ably, the server runs the command itself
  ;({ id: deviceId } = await orchestrator.registerDevice({
    companyId,
    ip: UNREACHABLE_IP
  }))
  await orchestrator.createOvertimeBands(companyId)
  const createdById = await orchestrator.createMember({
    ...owner,
    companyId,
    role: OWNER_ROLE
  })
  await synchronizationTokenModel.generate({ companyId, createdById })
})

const signIn = async (page: Page): Promise<void> => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel')
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(owner.email)
  await panel.getByLabel('Senha', { exact: true }).fill(owner.password)
  await panel.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/dashboard')
}

test.describe('Device commands', () => {
  test('Registers an employee and shows the result of sending and removing them', async ({
    page
  }) => {
    await signIn(page)
    await page.goto('/funcionarios')

    await page.getByRole('button', { name: 'Cadastrar funcionário' }).click()
    const sheet = page.getByRole('dialog', { name: 'Cadastrar funcionário' })
    await sheet.getByLabel('Nome').fill('Maria Teste')
    await sheet.getByLabel('PIS').fill('123.45678.90-1')
    await sheet.getByRole('button', { name: 'Cadastrar' }).click()
    await expect(sheet.getByText('PIS inválido')).toBeVisible()
    await expect(sheet.getByLabel('Nome')).toHaveValue('Maria Teste')

    await sheet.getByLabel('PIS').fill(PIS.fake().value)
    await sheet.getByLabel('Matrícula no relógio').fill('42')
    await sheet.getByRole('button', { name: 'Cadastrar' }).click()
    await expect(sheet).toBeHidden()
    await expect(
      page.getByText('Funcionário cadastrado com sucesso!')
    ).toBeVisible()

    const table = page.getByRole('table', { name: 'Funcionários' })
    await table
      .getByRole('button', { name: 'Relógio de ponto de Maria Teste' })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Relógio de ponto' })
    await expect(dialog).toContainText('Não está cadastrado no relógio.')

    await dialog.getByRole('button', { name: 'Enviar para o relógio' }).click()
    await expect(dialog).toContainText('Envio para o relógioFalhou')
    await expect(dialog).toContainText(UNREACHABLE)

    // Removing is only offered for someone the last synchronization found on the device
    const remove = dialog.getByRole('button', { name: 'Remover do relógio' })
    await expect(remove).toHaveCount(0)
    const [{ id: userId }] = await userModel.findManyByCompanyId(companyId)
    await deviceRepository.addUser({ deviceId, userId })
    await page.reload()
    await table
      .getByRole('button', { name: 'Relógio de ponto de Maria Teste' })
      .click()
    await remove.click()
    const confirmation = page.getByRole('alertdialog', {
      name: 'Remover do relógio?'
    })
    await expect(confirmation).toContainText('a biometria')
    await confirmation.getByRole('button', { name: 'Remover' }).click()
    await expect(confirmation).toBeHidden()
    await expect(dialog).toContainText('Remoção do relógioFalhou')
  })

  test('Shows the result of setting the date and time of the device', async ({
    page
  }) => {
    await signIn(page)
    await page.goto('/configuracoes/relogio')

    await page
      .getByRole('button', { name: 'Acertar data e hora do relógio' })
      .click()

    await expect(page.getByText('Acerto da data e da hora')).toBeVisible()
    await expect(page.getByText('Falhou', { exact: true })).toBeVisible()
    await expect(
      page.getByText('terminado pelo servidor do Easy Ponto, sem o agente')
    ).toBeVisible()
  })

  test('Explains why the company data cannot be brought from the device before the first synchronization', async ({
    page
  }) => {
    await signIn(page)
    await page.goto('/configuracoes/empresa')

    await page.getByRole('button', { name: 'Trazer do relógio' }).click()

    await expect(
      page.getByText(
        'Os dados da empresa no relógio de ponto ainda não chegaram.'
      )
    ).toBeVisible()
  })

  test('Tests the connection with the agent without Ably', async ({ page }) => {
    await signIn(page)
    await page.goto('/configuracoes/relogio')

    await page.getByRole('button', { name: 'Testar conexão' }).click()

    const status = page.getByRole('status').filter({
      hasText: 'Esta instalação não consegue chamar o agente'
    })
    await expect(status).toBeVisible()
    await expect(status).toContainText('computador da loja')
  })
})
