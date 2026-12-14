import { ValidationError } from '@/infra/errors'

export class SetupTokenNotConfiguredError extends ValidationError {
  constructor() {
    super({
      message: 'A configuração inicial está bloqueada.',
      action:
        'Defina o código de configuração (SETUP_TOKEN) nas variáveis de ambiente do app e publique o app de novo.',
      cause: 'SETUP_TOKEN is not set'
    })
    this.name = 'SetupTokenNotConfiguredError'
  }
}

export class InvalidSetupTokenError extends ValidationError {
  constructor() {
    super({
      message: 'O código de configuração está incorreto.',
      action:
        'Confira o código (SETUP_TOKEN) definido nas variáveis de ambiente do app.'
    })
    this.name = 'InvalidSetupTokenError'
  }
}
