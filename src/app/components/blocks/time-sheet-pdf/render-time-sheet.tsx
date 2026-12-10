import { renderToBuffer } from '@react-pdf/renderer'

import type { TTimeSheet } from '@/models/time-sheet/types'

import { HoursEvolutionDocument } from './hours-evolution-document'
import { TimeSheetDocument } from './time-sheet-document'

export const renderTimeSheetPdf = async (sheet: TTimeSheet): Promise<Buffer> =>
  await renderToBuffer(<TimeSheetDocument sheet={sheet} />)

export const renderHoursEvolutionPdf = async (
  sheet: TTimeSheet
): Promise<Buffer> =>
  await renderToBuffer(<HoursEvolutionDocument sheet={sheet} />)

const getFileName = (
  prefix: string,
  { period, employees }: TTimeSheet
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
