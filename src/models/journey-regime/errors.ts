import { NotFoundError, ValidationError } from '@/infra/errors'

export class JourneyRegimeVersionNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({ message: 'A versão do regime não foi encontrada.', cause })
    this.name = 'JourneyRegimeVersionNotFoundError'
  }
}

export class LastJourneyRegimeVersionError extends ValidationError {
  constructor() {
    super({
      message: 'O regime de jornada tem só esta versão.',
      action: 'Cadastre outra versão antes de remover esta.'
    })
    this.name = 'LastJourneyRegimeVersionError'
  }
}
