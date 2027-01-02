import type { Locator } from '@playwright/test'

// Opens the closed sections of a form, whose fields Playwright doesn't reach while they are hidden
export const openDisclosures = async (scope: Locator): Promise<void> => {
  await scope.locator('details:visible').evaluateAll((sections) => {
    for (const section of sections) {
      if (section instanceof HTMLDetailsElement) section.open = true
    }
  })
}
