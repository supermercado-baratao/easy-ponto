import { renderToBuffer } from '@react-pdf/renderer'

import type { TTimeSheet } from '@/models/time-sheet/types'

import { TimeSheetDocument } from './time-sheet-document'

export const renderTimeSheetPdf = async (sheet: TTimeSheet): Promise<Buffer> =>
  await renderToBuffer(<TimeSheetDocument sheet={sheet} />)

export const getTimeSheetFileName = ({
  period,
  employees
}: TTimeSheet): string =>
  [
    'espelho-de-ponto',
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
