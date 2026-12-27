import { expect, test } from '@playwright/test'

import type { User } from '@/infra/database/types'
import { userModel } from '@/models/user/model'
import orchestrator, { MOCKED_ADMIN } from '@/tests/orchestrator'

let user: User

test.beforeAll(async () => {
  const companyId = await orchestrator.findMockedCompanyId()
  const users = await userModel.findManyByCompanyId(companyId)
  user = users[12]
})

test.describe('Pending items', () => {
  test('Dismisses an employee without a schedule and restores it', async ({
    page
  }) => {
    const label = `${user.name} · Sem escala em vigor hoje`
    await page.goto('/pendencias')
    await expect(
      page.getByRole('link', { name: /^Pendências \(\d+ abertas?\)$/ })
    ).toBeVisible()
    const openPanel = page.getByRole('tabpanel', { name: /^Abertas/ })
    const unscheduled = openPanel.getByRole('region', {
      name: /^Funcionários sem escala/
    })
    const group = unscheduled.getByRole('link', {
      name: /^Funcionários sem escala/
    })
    await expect(group).toHaveAttribute('aria-expanded', 'false')
    await expect(unscheduled.getByRole('listitem')).toHaveCount(0)
    await group.click()
    await expect(
      unscheduled.getByRole('link', { name: `Resolver: ${label}` })
    ).toHaveAttribute(
      'href',
      `/funcionarios?${new URLSearchParams({ nome: user.name })}`
    )

    await unscheduled
      .getByRole('button', { name: `Dispensar: ${label}` })
      .click()
    await expect(
      page.getByText('Pendência dispensada com sucesso!')
    ).toBeVisible()
    await expect(page.getByRole('tab', { name: /^Abertas/ })).toBeFocused()
    await expect(
      unscheduled.getByRole('button', { name: `Dispensar: ${label}` })
    ).toHaveCount(0)

    await page.getByRole('tab', { name: /^Dispensadas/ }).click()
    const dismissedPanel = page.getByRole('tabpanel', { name: /^Dispensadas/ })
    await dismissedPanel
      .getByRole('link', { name: /^Funcionários sem escala/ })
      .click()
    await expect(
      dismissedPanel.getByText(`Dispensada por ${MOCKED_ADMIN.name} em`)
    ).toBeVisible()
    await dismissedPanel
      .getByRole('button', { name: `Restaurar: ${label}` })
      .click()
    await expect(
      page.getByText('Pendência restaurada com sucesso!')
    ).toBeVisible()
    await expect(page.getByRole('tab', { name: /^Dispensadas/ })).toBeFocused()
    await expect(
      dismissedPanel.getByText('Nenhuma pendência dispensada')
    ).toBeVisible()
  })

  test('Keeps the group and the page after dismissing an item', async ({
    page
  }) => {
    await page.goto('/pendencias?grupo=sem-escala')
    const group = page.getByRole('region', { name: /^Funcionários sem escala/ })
    await expect(group.getByRole('listitem')).toHaveCount(20)
    await group.getByRole('link', { name: 'Próxima' }).click()
    await expect(group.getByText(/^Página 2 de /)).toBeVisible()

    const dismissButton = group
      .getByRole('button', { name: /^Dispensar: / })
      .first()
    const name = await dismissButton.getAttribute('aria-label')
    await dismissButton.click()
    await expect(
      page.getByText('Pendência dispensada com sucesso!')
    ).toBeVisible()
    await expect(
      group.getByRole('button', { name: name!, exact: true })
    ).toHaveCount(0)
    await expect(group.getByText(/^Página 2 de /)).toBeVisible()
    await expect(page).toHaveURL('/pendencias?grupo=sem-escala&pagina=2')

    await page.goto('/pendencias?aba=dispensadas&grupo=sem-escala')
    await page
      .getByRole('button', { name: name!.replace('Dispensar', 'Restaurar') })
      .click()
    await expect(
      page.getByText('Pendência restaurada com sucesso!')
    ).toBeVisible()
  })
})
