import { ValidationError } from '@/infra/errors'

const MAX_LISTED_NAMES = 3

// Anexo VI of Portaria 671, record 03: the AEJ identifies each employee by the CPF
export class AejMissingCpfError extends ValidationError {
  constructor(names: string[]) {
    const listed = names.slice(0, MAX_LISTED_NAMES).join(', ')
    const others = names.length - MAX_LISTED_NAMES
    super({
      message: `O AEJ precisa do CPF de cada funcionário do período, e falta o de ${others > 0 ? `${listed} e mais ${others}` : listed}.`,
      action: 'Cadastre o CPF em Funcionários e gere o AEJ de novo.'
    })
    this.name = 'AejMissingCpfError'
  }
}

// Anexo VI of Portaria 671, record 02: a punch of the device names the REP by its serial number
export class AejMissingSerialNumberError extends ValidationError {
  constructor() {
    super({
      message: 'O número de fabricação do relógio ainda não foi lido.',
      action:
        'Sincronize os registros de ponto com o relógio e gere o AEJ de novo.'
    })
    this.name = 'AejMissingSerialNumberError'
  }
}

export class TimeSheetEmptyError extends ValidationError {
  constructor() {
    super({
      message: 'Nenhum funcionário tem batidas ou escala nesse período.',
      action: 'Escolha outro período.'
    })
    this.name = 'TimeSheetEmptyError'
  }
}
