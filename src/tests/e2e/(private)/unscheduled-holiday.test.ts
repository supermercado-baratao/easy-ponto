import { faker } from '@faker-js/faker'
import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { ADMIN_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { SIGNED_OUT_STORAGE_STATE } from '@/tests/_utils/e2e-auth'
import orchestrator from '@/tests/orchestrator'

test.use({ storageState: SIGNED_OUT_STORAGE_STATE })

const HOLIDAY = wallClockNow().subtract(3, 'day').format('YYYY-MM-DD')

const admin = {
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
}

let worked: User
let off: User

test.beforeAll(async () => {
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await orchestrator.createMember({ ...admin, companyId, role: ADMIN_ROLE })
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId)
  )
  ;[worked, off] = await userModel.findManyByCompanyId(companyId)
  for (const { id: userId } of [worked, off]) {
    await orchestrator.assignShift({
      companyId,
      userId,
      startDate: dayjs(HOLIDAY).subtract(1, 'day').format('YYYY-MM-DD'),
      days: [['08:00', '12:00', '13:00', '17:00']]
    })
  }
  const { id: deviceId } = await orchestrator.createDevice({ companyId })
  await punchRecordModel.createManyExistentsInAfd(
    ['08:00', '12:00'].map((time, index) => ({
      companyId,
      deviceId,
      userId: worked.id,
      datetime: new Date(`${HOLIDAY}T${time}:00Z`),
      afdDatetime: new Date(`${HOLIDAY}T${time}:00Z`),
      nsr: index + 1,
      registrationType: '3',
      hexadecimalCheckDigit: 'abcd'
    }))
  )
  await orchestrator.removeHolidays(companyId)
  await holidayModel.create(
    {
      companyId,
      date: HOLIDAY,
      name: 'Feriado trabalhado',
      scope: 'municipal',
      recurrence: 'once',
      schedule: 'off'
    },
    TEST_ACTOR
  )
})

test('Schedules who worked on a holiday from the pending item', async ({
  page
}) => {
  await page.goto('/entrar')
  const panel = page.getByRole('tabpanel')
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(admin.email)
  await panel.getByLabel('Senha', { exact: true }).fill(admin.password)
  await panel.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/(registros-de-ponto|configuracoes)/)

  await page.goto(
    `/registros-de-ponto?${new URLSearchParams({ funcionario: worked.id, inicio: HOLIDAY, fim: HOLIDAY })}`
  )
  await expect(
    page
      .getByRole('table', { name: 'Registros de ponto' })
      .getByText('Trabalho em feriado sem escala')
  ).toBeVisible()

  const group = page.getByRole('region', {
    name: /^Trabalho em feriado sem escala/
  })
  await page.goto('/pendencias?grupo=feriados-sem-escala')
  await group
    .getByRole('link', { name: new RegExp(`^Resolver: ${worked.name}`) })
    .click()

  const sheet = page.getByRole('dialog', { name: 'Escalar funcionários' })
  await expect(sheet.getByLabel('Data')).toHaveValue(
    dayjs(HOLIDAY).format('DD/MM/YYYY')
  )
  await expect(sheet.getByRole('checkbox', { name: worked.name })).toBeChecked()
  await expect(
    sheet.getByRole('checkbox', { name: off.name })
  ).not.toBeChecked()
  await sheet.getByRole('button', { name: 'Ver prévia' }).click()
  await expect(sheet.getByText('1 funcionário recebe o ajuste')).toBeVisible()
  await sheet.getByRole('button', { name: 'Salvar' }).click()
  await expect(sheet).toBeHidden()
  await expect(page).not.toHaveURL(/escalar=/)

  await page.goto('/pendencias')
  await expect(page.getByRole('tab', { name: /^Abertas/ })).toBeVisible()
  await expect(group).toHaveCount(0)
})
