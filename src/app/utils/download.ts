import type { TActionError } from '@/entry/action'
import { DOWNLOAD_FETCH_HEADER } from '@/entry/download'

import { showActionError } from './action-error'

const FILE_NAME_PATTERN = /filename\*=UTF-8''([^;]+)/

const saveFile = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoking the URL in the same task cancels the download in some browsers (WebKit)
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

const readError = async (response: Response): Promise<TActionError> => {
  try {
    return (await response.json()) as TActionError
  } catch {
    return { fatalError: true }
  }
}

// The files come from the Route Handlers of `src/app/api/downloads/`, which stream them past the
// response limit of Vercel (#205)
export const requestDownload = async (
  url: string,
  formData: FormData
): Promise<'saved' | 'empty' | 'failed'> => {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { [DOWNLOAD_FETCH_HEADER]: '1' },
      body: formData
    })
  } catch {
    showActionError({ fatalError: true })
    return 'failed'
  }
  // The session ended or the role changed: the handler redirected to the page the account reaches
  if (response.redirected) {
    location.assign(response.url)
    return 'failed'
  }
  if (response.status === 204) return 'empty'
  if (!response.ok) {
    showActionError(await readError(response))
    return 'failed'
  }
  const fileName = FILE_NAME_PATTERN.exec(
    response.headers.get('Content-Disposition') ?? ''
  )?.[1]
  saveFile(await response.blob(), decodeURIComponent(fileName ?? 'arquivo'))
  return 'saved'
}
