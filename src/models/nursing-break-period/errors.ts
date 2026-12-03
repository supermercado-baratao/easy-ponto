import { ValidationError } from '@/infra/errors'

export class NursingBreakPeriodClosedError extends ValidationError {
  constructor() {
    super({
      message:
        'Esse período de amamentação tem dias já fechados no banco de horas.',
      action:
        'Reabra o fechamento para mudar ou remover o período, ou mude só o fim para uma data depois dele.'
    })
    this.name = 'NursingBreakPeriodClosedError'
  }
}
