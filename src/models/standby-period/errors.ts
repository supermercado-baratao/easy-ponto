import { ValidationError } from '@/infra/errors'

export class StandbyPeriodClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Esse período tem dias num período fechado do banco de horas.',
      action: 'Reabra o fechamento para mudar ou remover o período.'
    })
    this.name = 'StandbyPeriodClosedError'
  }
}
