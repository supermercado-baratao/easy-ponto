'use client'

import { useSyncExternalStore } from 'react'

import { parseColumnChoices, type TColumnChoices } from './columns'

// `storage` only fires in the other tabs, so this tab announces its own changes
const CHANGE_EVENT = 'hours-report-columns-change'

const subscribe = (onChange: () => void): (() => void) => {
  addEventListener('storage', onChange)
  addEventListener(CHANGE_EVENT, onChange)
  return () => {
    removeEventListener('storage', onChange)
    removeEventListener(CHANGE_EVENT, onChange)
  }
}

// Only the screen changes: the bank statement, the accounting report and the payroll export stay complete (#302)
export const useColumnChoices = (
  storageKey: string
): {
  choices: TColumnChoices
  setChoices: (keys: string[], visible: boolean) => void
  reset: () => void
} => {
  // The server has no storage, so it renders the defaults and the browser applies the choices after hydrating
  const stored = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(storageKey),
    () => null
  )
  const choices = parseColumnChoices(stored)

  const save = (next: TColumnChoices | null): void => {
    if (next) localStorage.setItem(storageKey, JSON.stringify(next))
    else localStorage.removeItem(storageKey)
    dispatchEvent(new Event(CHANGE_EVENT))
  }

  return {
    choices,
    // Several keys at once, since each save starts from the choices of this render
    setChoices: (keys, visible) =>
      save({
        ...choices,
        ...Object.fromEntries(keys.map((key) => [key, visible]))
      }),
    reset: () => save(null)
  }
}
