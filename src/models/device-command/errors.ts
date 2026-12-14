import { KnownError, NotFoundError } from '@/infra/errors'

export class DeviceCommandNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({
      message: 'O comando do relógio não foi encontrado.',
      action: 'Atualize a página: ele pode ter sido removido.',
      cause
    })
    this.name = 'DeviceCommandNotFoundError'
  }
}

export class DeviceCommandNotRunningError extends KnownError {
  constructor(id: string) {
    super({
      message: 'O comando do relógio não está mais em andamento.',
      action: 'Peça o comando de novo em Easy Ponto.',
      statusCode: 409,
      cause: `Device command ${id} is not running`
    })
    this.name = 'DeviceCommandNotRunningError'
  }
}
