import { z } from 'zod'

import {
  InternalServerError,
  KnownError,
  ValidationError
} from '@/infra/errors'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'

const BEARER = /^Bearer (\S+)$/

const readToken = (request: Request): string =>
  BEARER.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''

const readBody = async (request: Request): Promise<unknown> => {
  const text = await request.text()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new ValidationError({
      cause: error,
      message: 'A requisição do agente de sincronização não é um JSON válido.',
      action: 'Atualize o agente de sincronização para a versão do Easy Ponto.'
    })
  }
}

const toErrorResponse = (error: unknown): Response => {
  console.error(error)
  if (error instanceof KnownError) {
    return Response.json(error.toJSON(), { status: error.statusCode })
  }
  // The agent and the app ship together, so a body the schemas refuse means mismatched versions
  if (error instanceof z.ZodError) {
    const validationError = new ValidationError({
      message: 'A requisição do agente de sincronização é inválida.',
      action: 'Atualize o agente de sincronização para a versão do Easy Ponto.'
    })
    return Response.json(validationError.toJSON(), { status: 400 })
  }
  const internalError = new InternalServerError({ cause: error })
  return Response.json(internalError.toJSON(), {
    status: internalError.statusCode
  })
}

// The agent at the store calls the app with the token of its company, which is the only source of the
// company: no field of the body names it (#196)
export const handleSynchronizationRequest = async <TOutputData>(
  request: Request,
  run: (params: { companyId: string; body: unknown }) => Promise<TOutputData>
): Promise<Response> => {
  try {
    const companyId = await synchronizationTokenModel.findCompanyId(
      readToken(request)
    )
    const data = await run({ companyId, body: await readBody(request) })
    return Response.json(data ?? null)
  } catch (error) {
    return toErrorResponse(error)
  }
}
