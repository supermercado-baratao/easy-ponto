import { ValidationError } from '@/infra/errors'

export class ExceptionAbsenceUnavailableError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Esse dia não conta como cumprido pela escala.',
      action: 'Atualize a página para ver os dias como estão agora.',
      cause
    })
    this.name = 'ExceptionAbsenceUnavailableError'
  }
}

export class ExceptionAbsenceClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Esse dia está num período fechado do banco de horas.',
      action: 'Reabra o período para mudar a falta do dia.'
    })
    this.name = 'ExceptionAbsenceClosedError'
  }
}
