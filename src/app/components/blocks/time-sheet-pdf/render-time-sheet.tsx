import { renderToBuffer } from '@react-pdf/renderer'

import type { TBankStatement } from '@/models/hours-bank/types'
import type { TTimeSheet } from '@/models/time-sheet/types'
import type { TSignedTimeSheet } from '@/models/time-sheet-signature/types'

import { BankStatementDocument } from './bank-statement-document'
import { HoursEvolutionDocument } from './hours-evolution-document'
import { TimeSheetDocument } from './time-sheet-document'

export const renderTimeSheetPdf = async (
  sheet: TTimeSheet,
  signatures?: TSignedTimeSheet[]
): Promise<Buffer> =>
  await renderToBuffer(
    <TimeSheetDocument sheet={sheet} signatures={signatures} />
  )

export const renderHoursEvolutionPdf = async (
  sheet: TTimeSheet
): Promise<Buffer> =>
  await renderToBuffer(<HoursEvolutionDocument sheet={sheet} />)

export const renderBankStatementPdf = async (
  statement: TBankStatement,
  signatures?: TSignedTimeSheet[]
): Promise<Buffer> =>
  await renderToBuffer(
    <BankStatementDocument statement={statement} signatures={signatures} />
  )

const getFileName = (
  prefix: string,
  {
    period,
    employees
  }: Pick<TTimeSheet | TBankStatement, 'period'> & {
    employees: { user: { name: string } }[]
  }
): string =>
  [
    prefix,
    employees.length === 1 ? employees[0].user.name : null,
    period.initialDate,
    period.finalDate
  ]
    .filter(Boolean)
    .join('_')
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .replaceAll(/[^\w.-]+/g, '-')
    .toLowerCase()
    .concat('.pdf')

export const getTimeSheetFileName = (sheet: TTimeSheet): string =>
  getFileName('espelho-de-ponto', sheet)

export const getHoursEvolutionFileName = (sheet: TTimeSheet): string =>
  getFileName('evolucao-de-horas', sheet)

export const getBankStatementFileName = (statement: TBankStatement): string =>
  getFileName('extrato-do-banco-de-horas', statement)
