import { NotFoundError, ValidationError } from '@/infra/errors'

export class PunchRecordNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({
      message: 'A batida não foi encontrada.',
      action: 'Atualize a página para ver as batidas como estão agora.',
      cause
    })
    this.name = 'PunchRecordNotFoundError'
  }
}

// The device punches are the record of the REP, so they are only disregarded, never changed (Portaria 671, art. 84, V)
export class PunchRecordNotIncludedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Só uma batida incluída pode ser editada ou removida.',
      action: 'Desconsidere a batida do relógio, informando o motivo.',
      cause
    })
    this.name = 'PunchRecordNotIncludedError'
  }
}

export class PunchRecordClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Essa batida está num período fechado do banco de horas.',
      action: 'Reabra o período para tratar as batidas dele.'
    })
    this.name = 'PunchRecordClosedError'
  }
}

export class PunchRecordMinuteTakenError extends ValidationError {
  constructor() {
    super({
      message: 'Já existe outra batida nesse horário.',
      action: 'Remova ou desconsidere a outra batida antes de restaurar essa.'
    })
    this.name = 'PunchRecordMinuteTakenError'
  }
}

// An included punch that is wrong is edited or removed, so it never needs to be disregarded
export class PunchRecordIncludedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Uma batida incluída não pode ser desconsiderada.',
      action: 'Edite ou remova a batida incluída.',
      cause
    })
    this.name = 'PunchRecordIncludedError'
  }
}
