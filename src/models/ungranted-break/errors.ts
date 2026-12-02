import { ValidationError } from '@/infra/errors'

export class UngrantedBreakNotPreAssignedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Esse dia não tem intervalo pré-assinalado descontado.',
      action: 'Atualize a página para ver os dias como estão agora.',
      cause
    })
    this.name = 'UngrantedBreakNotPreAssignedError'
  }
}

export class UngrantedBreakClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Esse dia está num período fechado do banco de horas.',
      action: 'Reabra o período para mudar o intervalo do dia.'
    })
    this.name = 'UngrantedBreakClosedError'
  }
}
