import { z } from 'zod'

import type { SigningCertificate } from '@/infra/database/types'
import { toWallClock } from '@/infra/dayjs'
import { signingCertificateRepository } from '@/repositories/signing-certificate-repository'

import { readPfx, signDetached, type TCertificateContent } from './_utils/pkcs'
import {
  SigningCertificateExpiredError,
  SigningCertificateNotFoundError
} from './errors'
import { companySchema, saveSchema } from './schema'
import type {
  TSigningCertificateCompanyParams,
  TSigningCertificateSaveData,
  TSigningCertificateSummary
} from './types'

const toSummary = ({
  holderName,
  holderDocument,
  validFrom,
  validUntil,
  email,
  updatedAt
}: SigningCertificate): TSigningCertificateSummary => ({
  holderName,
  holderDocument,
  validFrom,
  validUntil,
  email,
  updatedAt
})

const fieldError = (path: string, message: string): z.ZodError =>
  new z.ZodError([{ code: 'custom', path: [path], message, input: undefined }])

const readUpload = (
  pfx: Buffer,
  password: string,
  now: Date
): TCertificateContent => {
  if (!password) throw fieldError('password', 'Informe a senha do certificado')
  let content: TCertificateContent | null
  try {
    content = readPfx(pfx, password)
  } catch (error) {
    console.error(error)
    // forge says so when the MAC of the file doesn't match the password
    throw /password/i.test(String(error))
      ? fieldError('password', 'Senha incorreta')
      : fieldError('file', 'O arquivo não é um certificado A1 (.pfx ou .p12)')
  }
  if (!content) {
    throw fieldError(
      'file',
      'O certificado não é um e-CPF ou e-CNPJ da ICP-Brasil'
    )
  }
  if (content.validUntil <= now) {
    throw fieldError(
      'file',
      `O certificado venceu em ${toWallClock(content.validUntil).format('DD/MM/YYYY')}`
    )
  }
  return content
}

const findSummary = async (
  params: TSigningCertificateCompanyParams
): Promise<TSigningCertificateSummary | null> => {
  const { companyId } = companySchema.parse(params)
  const certificate =
    await signingCertificateRepository.findByCompanyId(companyId)
  return certificate && toSummary(certificate)
}

// Without a new file, only the email changes, so the editor doesn't send the certificate again to fix it
const save = async (
  data: TSigningCertificateSaveData
): Promise<TSigningCertificateSummary> => {
  const { companyId, file, password, email } = saveSchema.parse(data)
  if (!file) {
    const updated = await signingCertificateRepository.updateEmail({
      companyId,
      email
    })
    if (!updated) throw fieldError('file', 'Selecione o certificado')
    return toSummary(updated)
  }
  const pfx = Buffer.from(await file.arrayBuffer())
  const { holderName, holderDocument, validFrom, validUntil } = readUpload(
    pfx,
    password,
    new Date()
  )
  return toSummary(
    await signingCertificateRepository.upsert({
      companyId,
      pfx,
      password,
      holderName,
      holderDocument,
      validFrom,
      validUntil,
      email
    })
  )
}

const remove = async (
  params: TSigningCertificateCompanyParams
): Promise<void> => {
  const { companyId } = companySchema.parse(params)
  await signingCertificateRepository.delete(companyId)
}

const sign = async ({
  companyId,
  content,
  signedAt
}: {
  companyId: string
  content: Buffer
  signedAt: Date
}): Promise<{
  signature: Buffer
  certificate: TSigningCertificateSummary
}> => {
  const saved = await signingCertificateRepository.findByCompanyId(companyId)
  if (!saved) throw new SigningCertificateNotFoundError()
  if (saved.validUntil <= signedAt) {
    throw new SigningCertificateExpiredError(saved.validUntil)
  }
  const certificate = readPfx(saved.pfx, saved.password)
  if (!certificate)
    throw new Error(`Saved certificate of ${companyId} unreadable`)
  return {
    signature: await signDetached({ content, certificate, signedAt }),
    certificate: toSummary(saved)
  }
}

export const signingCertificateModel = { findSummary, save, remove, sign }
