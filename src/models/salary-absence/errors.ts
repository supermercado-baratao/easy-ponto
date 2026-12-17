import { ValidationError } from '@/infra/errors'

export class SalaryAbsenceUnavailableError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Esse dia não tem uma falta que iria para o banco de horas.',
      action: 'Atualize a página para ver os dias como estão agora.',
      cause
    })
    this.name = 'SalaryAbsenceUnavailableError'
  }
}

export class SalaryAbsenceClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Esse dia está num período fechado do banco de horas.',
      action: 'Reabra o período para mudar o desconto da falta.'
    })
    this.name = 'SalaryAbsenceClosedError'
  }
}
