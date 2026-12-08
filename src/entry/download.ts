// Next exports no public way to read the URL of `redirect()`, which the session functions throw
import { getURLFromRedirectError } from 'next/dist/client/components/redirect'
import { isRedirectError } from 'next/dist/client/components/redirect-error'

import { toActionError } from './action'

export type TDownload = {
  fileName: string
  type: string
  content: Uint8Array
}

// Sent by `requestDownload`: without it, the form was posted natively, before hydration
export const DOWNLOAD_FETCH_HEADER = 'X-Download-Fetch'

const CHUNK_BYTES = 64 * 1024

// Vercel refuses a response over 4.5 MB unless it is streamed, and the Espelho de Ponto of the whole
// company over a long period passes it (#205)
const toStream = (content: Uint8Array): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start: (controller): void => {
      for (let start = 0; start < content.length; start += CHUNK_BYTES) {
        controller.enqueue(content.subarray(start, start + CHUNK_BYTES))
      }
      controller.close()
    }
  })

// `redirect()` answers 307 in a Route Handler, which repeats the POST on the page it leads to, so the
// session's redirect becomes a 303, followed with a GET
const toSeeOther = (request: Request, path: string): Response =>
  Response.redirect(new URL(path, request.url), 303)

// A native post can't show a toast, so it goes back to the page that sent it rather than to the JSON
const getReferrerPath = (request: Request): string => {
  const referrer = request.headers.get('referer')
  if (!referrer) return '/'
  const url = new URL(referrer)
  return url.origin === new URL(request.url).origin
    ? `${url.pathname}${url.search}`
    : '/'
}

const toErrorResponse = (request: Request, error: unknown): Response => {
  const { fatalError, message, action } = toActionError(error)
  if (!request.headers.has(DOWNLOAD_FETCH_HEADER)) {
    return toSeeOther(request, getReferrerPath(request))
  }
  return Response.json(
    { fatalError, message, action },
    { status: fatalError ? 500 : 400 }
  )
}

export const handleDownload = async <TSession>(
  request: Request,
  readSession: () => Promise<TSession>,
  run: (session: TSession, formData: FormData) => Promise<TDownload | null>
): Promise<Response> => {
  let session: TSession
  try {
    session = await readSession()
  } catch (error) {
    return isRedirectError(error)
      ? toSeeOther(request, getURLFromRedirectError(error))
      : toErrorResponse(request, error)
  }
  try {
    const download = await run(session, await request.formData())
    if (!download) return new Response(null, { status: 204 })
    return new Response(toStream(download.content), {
      headers: {
        'Content-Type': download.type,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(download.fileName)}`
      }
    })
  } catch (error) {
    return toErrorResponse(request, error)
  }
}
