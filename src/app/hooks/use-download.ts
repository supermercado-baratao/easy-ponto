import { type FormEvent, useState } from 'react'

import { requestDownload } from '@/app/utils/download'

type TDownloadResult = Awaited<ReturnType<typeof requestDownload>>

// The form posts to the Route Handler of its `action` (or of the button's `formAction`), so it still
// downloads the file before hydration; once hydrated, the request goes through `fetch` to show the errors
export const useDownload = (
  onDone?: (result: TDownloadResult, url: string) => void
): {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  pendingUrl: string | null
} => {
  const [pendingUrl, setPendingUrl] = useState<string | null>(null)

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (pendingUrl) return
    const form = event.currentTarget
    const { submitter } = event.nativeEvent as SubmitEvent
    const url =
      submitter?.getAttribute('formaction') ?? form.getAttribute('action')
    if (!url) return
    setPendingUrl(url)
    void requestDownload(url, new FormData(form, submitter))
      .then((result) => onDone?.(result, url))
      .finally(() => setPendingUrl(null))
  }

  return { onSubmit, pendingUrl }
}
