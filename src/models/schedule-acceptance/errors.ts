import { ValidationError } from '@/infra/errors'

export class ScheduleAcceptanceNotNeededError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'As batidas desse dia não estão fora do horário da escala.',
      action: 'Atualize a página para ver os dias como estão agora.',
      cause
    })
    this.name = 'ScheduleAcceptanceNotNeededError'
  }
}

export class ScheduleAcceptanceClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Esse dia está num período fechado do banco de horas.',
      action: 'Reabra o período para mudar o horário aceito do dia.'
    })
    this.name = 'ScheduleAcceptanceClosedError'
  }
}
