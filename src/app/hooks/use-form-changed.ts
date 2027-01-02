import { type RefObject, useEffect, useRef, useState } from 'react'

const readForm = (form: HTMLFormElement): string =>
  JSON.stringify([...new FormData(form)])

// Tells whether the form still holds what it opened with, so an edit that changes nothing has nothing to save
// (#361). `check` goes in the `onChange` of the form and of the fields that don't send one, as a select
export const useFormChanged = (
  formReference: RefObject<HTMLFormElement | null>
): { isChanged: boolean; check: () => void } => {
  const initial = useRef<string | null>(null)
  const [isChanged, setIsChanged] = useState(false)

  useEffect(() => {
    if (formReference.current) initial.current = readForm(formReference.current)
  }, [formReference])

  return {
    isChanged,
    // The inputs of a checkbox and of a select only have the new value after the render
    check: () =>
      requestAnimationFrame(() => {
        if (!formReference.current) return
        setIsChanged(readForm(formReference.current) !== initial.current)
      })
  }
}
