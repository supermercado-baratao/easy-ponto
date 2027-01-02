const MAX_WAIT_MILLISECONDS = 5000

const HIGHLIGHT_DURATION_MILLISECONDS = 2500

const highlight = (element: HTMLElement): void => {
  element.scrollIntoView({ block: 'center' })
  const color = getComputedStyle(element).getPropertyValue('--muted')
  element.animate(
    [{ backgroundColor: color }, { backgroundColor: color, offset: 0.6 }, {}],
    {
      duration: HIGHLIGHT_DURATION_MILLISECONDS
    }
  )
}

// A new record lands wherever the order of its list puts it, often out of sight, so the page goes to it (#361). The
// list only renders it some time after the action, and the sheet that closes gives the focus back to its button,
// which scrolls the page too, so this waits for both
export const highlightRecord = (elementId: string): void => {
  const startedAt = Date.now()
  const check = (): void => {
    const element = document.querySelector<HTMLElement>(
      `#${CSS.escape(elementId)}`
    )
    const isSheetOpen = !!document.querySelector('[data-slot="sheet-content"]')
    if (element && !isSheetOpen) {
      highlight(element)
      return
    }
    if (Date.now() - startedAt < MAX_WAIT_MILLISECONDS) setTimeout(check, 100)
  }
  setTimeout(check, 100)
}
