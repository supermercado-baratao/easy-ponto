import { headers } from 'next/headers'

import type { TSignatureClient } from '@/models/time-sheet-signature/types'

// Vercel overwrites x-forwarded-for with the client's address, so the browser can't forge where an answer came
// from (#229)
export const getRequestClient = async (): Promise<TSignatureClient> => {
  const requestHeaders = await headers()
  const forwarded = requestHeaders
    .get('x-forwarded-for')
    ?.split(',', 1)[0]
    ?.trim()
  return {
    ip: forwarded || requestHeaders.get('x-real-ip'),
    userAgent: requestHeaders.get('user-agent')
  }
}
