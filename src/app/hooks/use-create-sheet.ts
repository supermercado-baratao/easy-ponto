import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { CREATE_PARAMETER } from '@/app/utils/create-link'

export const useCreateSheet = (
  openOnLoad: boolean
): [boolean, (open: boolean) => void] => {
  // Kept from the first render, since the page renders again without the parameter and a new `changeOpen` would
  // run the effects of the form that depend on it, such as the toast of the save, once more
  const [openedByLink] = useState(openOnLoad)
  const [open, setOpen] = useState(openOnLoad)
  const router = useRouter()

  // The link that opened the form leaves its parameter, which would open it again on a reload
  const changeOpen = (next: boolean): void => {
    setOpen(next)
    if (next || !openedByLink) return
    const url = new URL(location.href)
    if (!url.searchParams.has(CREATE_PARAMETER)) return
    url.searchParams.delete(CREATE_PARAMETER)
    router.replace(`${url.pathname}${url.search}`, { scroll: false })
  }

  return [open, changeOpen]
}
