import { expect, test } from '@playwright/test'

import { deviceUsers } from '@/tests/_mocks/device-users'

const { name } = deviceUsers[0]

test.describe('Icon buttons', () => {
  test('Shows the action of an icon button on keyboard focus and on hover', async ({
    page
  }) => {
    await page.goto('/funcionarios')
    const table = page.getByRole('table', { name: 'Funcionários' })
    const button = table.getByRole('button', {
      name: `Relógio de ponto de ${name}`
    })
    const tooltip = page.getByText('Relógio de ponto', { exact: true })

    // Until the page hydrates, the focus opens nothing, so the keyboard repeats it
    await expect(async () => {
      await button.focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expect(button).toBeFocused({ timeout: 1000 })
      await expect(tooltip).toBeVisible({ timeout: 1000 })
    }).toPass()

    await page.keyboard.press('Escape')
    await expect(tooltip).toBeHidden()
    await table.getByRole('button', { name: `Editar ${name}` }).hover()
    await expect(page.getByText('Editar', { exact: true })).toBeVisible()
  })
})
