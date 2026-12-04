import { NotFoundError, ValidationError } from '@/infra/errors'

export class UserNotDismissedError extends ValidationError {
  constructor(cause: string) {
    super({
      message:
        'Só um funcionário desligado, com a data do desligamento, pode ser readmitido.',
      action: 'Informe o desligamento em Funcionários antes de readmiti-lo.',
      cause
    })
    this.name = 'UserNotDismissedError'
  }
}

export class UserEmploymentNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({
      message: 'O vínculo anterior do funcionário não foi encontrado.',
      action:
        'Atualize a página: a readmissão pode ter sido desfeita em outra aba.',
      cause
    })
    this.name = 'UserEmploymentNotFoundError'
  }
}

export class ReadmissionDismissedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'O funcionário foi desligado de novo depois da readmissão.',
      action:
        'Mude a situação do funcionário para desfazer o último desligamento antes de desfazer a readmissão.',
      cause
    })
    this.name = 'ReadmissionDismissedError'
  }
}

export class ReadmissionClosedError extends ValidationError {
  constructor(cause: string) {
    super({
      message:
        'O banco de horas já foi fechado num período depois da readmissão.',
      action: 'Reabra o fechamento para desfazer a readmissão.',
      cause
    })
    this.name = 'ReadmissionClosedError'
  }
}

export class ReadmissionVacationError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'O funcionário tem férias planejadas depois do desligamento.',
      action:
        'Remova em Férias as férias depois do desligamento para desfazer a readmissão.',
      cause
    })
    this.name = 'ReadmissionVacationError'
  }
}
