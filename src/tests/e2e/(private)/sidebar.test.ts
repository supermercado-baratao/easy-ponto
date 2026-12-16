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

  test('Leads an item with sub-items to the first one', async ({ page }) => {
    await page.goto('/registros-de-ponto')
    await page.getByRole('link', { name: 'Configurações', exact: true }).click()

    await expect(page).toHaveURL('/configuracoes')
    await expect(
      page.getByRole('link', { name: 'Visão geral' })
    ).toHaveAttribute('aria-current', 'page')
  })

  test('Shows the current page on the item while its sub-items are closed', async ({
    page
  }) => {
    await page.goto('/configuracoes/relogio')
    // The page's breadcrumb links to the settings too
    const settings = page
      .locator('[data-slot="sidebar"]')
      .getByRole('link', { name: 'Configurações', exact: true })
    const toggle = page.getByRole('button', {
      name: 'Páginas de Configurações'
    })
    await expect(settings).not.toHaveAttribute('aria-current')

    // The toggle only works once the page hydrates
    await expect(async () => {
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'false', {
        timeout: 1000
      })
    }).toPass()

    await expect(settings).toHaveAttribute('aria-current', 'location')
  })

  test('Opens and closes the sub-items without leaving the page', async ({
    page
  }) => {
    await page.goto('/registros-de-ponto')
    const toggle = page.getByRole('button', {
      name: 'Páginas de Configurações'
    })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')

    // The toggle only works once the page hydrates
    await expect(async () => {
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'true', {
        timeout: 1000
      })
    }).toPass()
    await expect(page.getByRole('link', { name: 'Visão geral' })).toBeVisible()
    await toggle.click()

    await expect(page.getByRole('link', { name: 'Visão geral' })).toBeHidden()
    await expect(page).toHaveURL('/registros-de-ponto')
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
