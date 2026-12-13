import { NotFoundError, ValidationError } from '@/infra/errors'

export class EmployeeRequestNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({
      message: 'A solicitação não foi encontrada.',
      action: 'Atualize a página para ver as solicitações como estão agora.',
      cause
    })
    this.name = 'EmployeeRequestNotFoundError'
  }
}

export class EmployeeRequestNotPendingError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Essa solicitação já não está pendente.',
      action: 'Atualize a página para ver as solicitações como estão agora.',
      cause
    })
    this.name = 'EmployeeRequestNotPendingError'
  }
}

export class EmployeeRequestClosedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Essa data está num período fechado do banco de horas.',
      action: 'Recuse a solicitação ou reabra o período para aprová-la.',
      cause
    })
    this.name = 'EmployeeRequestClosedError'
  }
}

export class EmployeeRequestMinuteTakenError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'O funcionário já tem uma batida nesse horário.',
      action:
        'Confira as batidas do dia em Registros de Ponto e recuse a solicitação.',
      cause
    })
    this.name = 'EmployeeRequestMinuteTakenError'
  }
}

export class EmployeeRequestOverlapError extends ValidationError {
  constructor(justification: string, cause: string) {
    super({
      message: `O funcionário já tem uma justificativa nesse período: ${justification}.`,
      action:
        'Confira as justificativas em Registros de Ponto e recuse a solicitação, ou remova a outra justificativa.',
      cause
    })
    this.name = 'EmployeeRequestOverlapError'
  }
}

export class EmployeeRequestTypeRemovedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'O tipo de justificativa dessa solicitação foi removido.',
      action:
        'Recuse a solicitação e peça ao funcionário para solicitar de novo.',
      cause
    })
    this.name = 'EmployeeRequestTypeRemovedError'
  }
}

export class JustificationTypeNotRequestableError extends NotFoundError {
  constructor(cause: string) {
    super({
      message: 'Esse tipo de justificativa não está liberado para solicitação.',
      action: 'Atualize a página para ver os tipos liberados agora.',
      cause
    })
    this.name = 'JustificationTypeNotRequestableError'
  }
}

export class EmployeeRequestRestSwapError extends ValidationError {
  constructor(problem: string, cause: string) {
    super({
      message: `A troca de folga não é mais possível: ${problem}.`,
      action:
        'Confira o dia no Calendário e recuse a solicitação, ou desfaça o que mudou.',
      cause
    })
    this.name = 'EmployeeRequestRestSwapError'
  }
}
