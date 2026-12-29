import { DOCUMENT_TYPES } from '@/constants/document-type'
import {
  CNPJ_LENGTH,
  CPF_LENGTH,
  PIS_LENGTH,
  REP_SERIAL_NUMBER_LENGTH
} from '@/constants/length'
import { normalizeLeftZeros } from '@/infra/normalize'
import { DeviceUserDocumentMissingError } from '@/models/device/errors'
import type {
  TDeviceCompany,
  TDeviceIdentifier,
  TDeviceUser,
  TDeviceUserDocuments,
  TDeviceUserInput
} from '@/models/device/types'

import type {
  TControlIdAboutRep,
  TControlIdCompany,
  TControlIdUser,
  TControlIdUserInput
} from './types'

// The device returns the documents as numbers, which drop the leading zeros
export const mapControlIdCompany = (
  company: TControlIdCompany
): TDeviceCompany => ({
  name: company.name,
  address: company.address,
  cpf: normalizeLeftZeros(company.cpf, CPF_LENGTH),
  tipoDoc: company.tipo_doc,
  cpfCnpj: normalizeLeftZeros(
    company.cpf_cnpj,
    company.tipo_doc === DOCUMENT_TYPES.cnpj ? CNPJ_LENGTH : CPF_LENGTH
  ),
  cei: company.cei.toString()
})

// The device takes the CPF and the CEI as numbers, and a company without a CEI has 0 (#270)
export const mapToControlIdCompany = (
  company: TDeviceCompany
): TControlIdCompany => ({
  name: company.name,
  address: company.address,
  cpf: Number(company.cpf || 0),
  tipo_doc: company.tipoDoc,
  cpf_cnpj: company.cpfCnpj,
  cei: Number(company.cei || 0)
})

export const mapControlIdUser = (user: TControlIdUser): TDeviceUser => ({
  name: user.name,
  pis: user.pis ? normalizeLeftZeros(user.pis, PIS_LENGTH) : null,
  cpf: user.cpf ? normalizeLeftZeros(user.cpf, CPF_LENGTH) : null,
  code: user.code.toString(),
  registration: user.registration.toString(),
  rfid: user.rfid.toString(),
  bars: user.bars.toString(),
  password: user.password,
  templatesCount: user.templates_count
})

export const mapControlIdSerialNumber = ({
  nSerie
}: TControlIdAboutRep): string =>
  normalizeLeftZeros(nSerie, REP_SERIAL_NUMBER_LENGTH)

export const getDocument = (
  user: TDeviceUserDocuments,
  identifier: TDeviceIdentifier
): number => {
  const document = user[identifier]
  if (!document) throw new DeviceUserDocumentMissingError(identifier)
  return Number(document)
}

// The device takes the documents and the registration as numbers, and a user without a registration has 0
export const mapToControlIdUser = (
  user: TDeviceUserInput,
  identifier: TDeviceIdentifier
): TControlIdUserInput => ({
  [identifier]: getDocument(user, identifier),
  name: user.name,
  registration: Number(user.registration || 0)
})

export const isSameControlIdUser = (
  deviceUser: TControlIdUser,
  user: TControlIdUserInput,
  identifier: TDeviceIdentifier
): boolean =>
  deviceUser[identifier] === user[identifier] &&
  deviceUser.name === user.name &&
  deviceUser.registration === user.registration
