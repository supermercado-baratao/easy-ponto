import { NotFoundError } from '@/infra/errors'

export class PunchReasonNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({
      message: 'O motivo não foi encontrado.',
      action: 'Atualize a página para ver os motivos como estão agora.',
      cause
    })
    this.name = 'PunchReasonNotFoundError'
  }
}
