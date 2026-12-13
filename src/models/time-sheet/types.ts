import type { TJustificationWithType, User } from '@/infra/database/types'
import type { TBankMovement } from '@/models/hours-bank/utils'
import type { TJourneyDay, TJourneyTotals } from '@/models/journey/types'
import type { TNightWork } from '@/models/journey-regime/utils'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import type { TResolvedDay, TShiftPair } from '@/models/shift-assignment/utils'

export type TTimeSheetCompany = {
  name: string
  // Anexo VI of Portaria 671: 1 for a CNPJ, 2 for a CPF
  documentType: 'cnpj' | 'cpf'
  document: string
  cei: string | null
}

export type TTimeSheetUser = Pick<
  User,
  | 'id'
  | 'name'
  | 'cpf'
  | 'pis'
  | 'admissionDate'
  | 'position'
  | 'contractType'
  | 'untrackedReason'
>

export type TTimeSheetDay = TJourneyDay & {
  schedule: TResolvedDay | null
  justifications: TJustificationWithType[]
}

export type TContractualSchedule = {
  code: string
  pairs: TShiftPair[]
  // The duration counts the night hours by the reduced hour, as the AEJ asks (Anexo VI, record 04)
  minutes: number
}

export type TTimeSheetEmployee = {
  user: TTimeSheetUser
  days: TTimeSheetDay[]
  totals: TJourneyTotals
  bankMovements: TBankMovement[]
}

export type TTimeSheet = {
  company: TTimeSheetCompany
  period: TPunchRecordPeriod
  // The store's wall-clock time of the issue, like every other date of the app
  issuedAt: string
  nightWork: TNightWork | null
  employees: TTimeSheetEmployee[]
}

export type TTimeSheetFindParams = {
  companyId: string
  initialDate?: string
  finalDate?: string
  userId?: string
  userIds?: string[]
}

// A REP of the punches of the AEJ, which its marks name by the position in record 02
export type TAejRep = {
  deviceId: string
  serialNumber: string
}

export type TAejProgram = {
  name: string
  version: string
  developerName: string
  developerDocument: string
  developerEmail: string
}

export type TAejFile = {
  fileName: string
  content: Buffer
  signatureFileName: string
  signature: Buffer
}
