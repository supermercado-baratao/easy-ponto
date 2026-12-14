import { expect, test } from '@playwright/test'

test.describe('Sidebar', () => {
  test('Finds a page by its name without the accents', async ({ page }) => {
    await page.goto('/registros-de-ponto')
    const search = page.getByRole('dialog', { name: 'Buscar' })
    // The shortcut only works once the page hydrates
    await expect(async () => {
      await page.keyboard.press('ControlOrMeta+k')
      await expect(search).toBeVisible({ timeout: 1000 })
    }).toPass()
    await search.getByRole('combobox').fill('absenteismo')
    await expect(search.getByRole('option')).toHaveText(['Absenteísmo'])
    await page.keyboard.press('Enter')

    await expect(page).toHaveURL('/absenteismo')
    await expect(
      page.getByRole('link', { name: 'Absenteísmo' })
    ).toHaveAttribute('aria-current', 'page')
  })

  test('Keeps a closed group closed after a reload', async ({ page }) => {
    await page.goto('/registros-de-ponto')
    const registry = page.getByRole('button', { name: 'Cadastro' })
    await expect(registry).toHaveAttribute('aria-expanded', 'true')

    await registry.click()
    await expect(page.getByRole('link', { name: 'Funcionários' })).toBeHidden()
    await page.reload()

    await expect(
      page.getByRole('button', { name: 'Cadastro' })
    ).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('link', { name: 'Funcionários' })).toBeHidden()
  })

  test('Opens the closed group of the current page', async ({ page }) => {
    await page.goto('/registros-de-ponto')
    await page.getByRole('button', { name: 'Cadastro' }).click()
    await page.goto('/funcionarios')

    await expect(
      page.getByRole('button', { name: 'Cadastro' })
    ).toHaveAttribute('aria-expanded', 'true')
  })
})
