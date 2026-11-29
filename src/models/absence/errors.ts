import { ValidationError } from '@/infra/errors'

export class AbsenceNotFoundError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Esse dia não é uma falta injustificada que pode virar folga.',
      action: 'Atualize a página para ver os dias como estão agora.',
      cause
    })
    this.name = 'AbsenceNotFoundError'
  }
}

export class AbsenceClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Essa falta está num período fechado do banco de horas.',
      action: 'Reabra o período para usar uma folga no lugar da falta.'
    })
    this.name = 'AbsenceClosedError'
  }
}
