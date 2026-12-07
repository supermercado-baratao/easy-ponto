import { KnownError } from '@/infra/errors'

export class InvalidSynchronizationTokenError extends KnownError {
  constructor() {
    super({
      message: 'O token de sincronização é inválido.',
      action:
        'Gere um novo token em Configurações e atualize o arquivo .env do agente de sincronização.',
      statusCode: 401
    })
    this.name = 'InvalidSynchronizationTokenError'
  }
}
