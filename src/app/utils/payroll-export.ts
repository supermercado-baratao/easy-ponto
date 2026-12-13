import { getOvertimeLabel } from '@/app/utils/overtime'
import type { TPayrollEventReference } from '@/models/payroll-export/types'

// The labels of the columns of the accounting report, so the codes name the totals the accountant sees
export const getPayrollEventLabel = ({
  event,
  percentage
}: TPayrollEventReference): string => {
  switch (event) {
    case 'payable': {
      return `${getOvertimeLabel(Number(percentage), { plural: true })} a pagar`
    }
    case 'night': {
      return `Noturno (${Number(percentage)}%)`
    }
    case 'salary-absence': {
      return 'Faltas descontadas'
    }
    case 'salary-absence-days': {
      return 'Dias de falta'
    }
    case 'lost-weekly-rests': {
      return 'DSR perdidos'
    }
    case 'lost-holidays': {
      return 'Feriados perdidos'
    }
    case 'under-floor': {
      return 'Desconto abaixo do piso'
    }
    case 'suppressed-break': {
      return 'Intervalo suprimido'
    }
    case 'suppressed-rest': {
      return 'Descanso suprimido'
    }
    case 'on-call': {
      return 'Sobreaviso (1/3)'
    }
    case 'standby': {
      return 'Prontidão (2/3)'
    }
    case 'termination-discount': {
      return 'Desconto na rescisão'
    }
  }
}
