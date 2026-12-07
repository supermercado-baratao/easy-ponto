import { KnownError, ValidationError } from '@/infra/errors'

const RETRY_ACTION =
  'Nenhuma batida foi salva. Se o erro continuar, entre em contato com o suporte.'

export class SynchronizationStartDateMissingError extends ValidationError {
  constructor() {
    super({
      message: 'A data de início da sincronização não foi definida.',
      action:
        'Defina em Configurações a partir de que data as batidas do relógio devem ser lidas.'
    })
    this.name = 'SynchronizationStartDateMissingError'
  }
}

export class SynchronizationRunningError extends KnownError {
  constructor() {
    super({
      message: 'Uma sincronização com o relógio já está em andamento.',
      action: 'Aguarde até ela terminar e tente novamente.',
      statusCode: 409
    })
    this.name = 'SynchronizationRunningError'
  }
}

export class SynchronizationNotRunningError extends KnownError {
  constructor(id: string) {
    super({
      message: 'A sincronização não está mais em andamento.',
      action: 'Inicie uma nova sincronização.',
      statusCode: 409,
      cause: `Synchronization ${id} is not running`
    })
    this.name = 'SynchronizationNotRunningError'
  }
}

export class DeviceSerialNumberChangedError extends ValidationError {
  constructor({ saved, received }: { saved: string; received: string }) {
    super({
      message: `O relógio de ponto mudou: o número de fabricação salvo é ${saved}, e o relógio respondeu ${received}.`,
      action:
        'Confira se o endereço IP em Configurações é o do relógio da empresa. A troca do relógio ainda não é suportada.'
    })
    this.name = 'DeviceSerialNumberChangedError'
  }
}

export class AfdMarkerMissingError extends ValidationError {
  constructor(nsr: number) {
    super({
      message: `O relógio de ponto não devolveu o último registro recebido (NSR ${nsr}).`,
      action: `Confira se o relógio foi reiniciado ou trocado. ${RETRY_ACTION}`
    })
    this.name = 'AfdMarkerMissingError'
  }
}

export class AfdMarkerChangedError extends ValidationError {
  constructor(nsr: number) {
    super({
      message: `O registro de NSR ${nsr} do relógio de ponto não é o mesmo recebido antes.`,
      action: `Confira se o relógio foi reiniciado ou trocado. ${RETRY_ACTION}`
    })
    this.name = 'AfdMarkerChangedError'
  }
}

export class AfdGapError extends ValidationError {
  constructor({ from, to }: { from: number; to: number }) {
    super({
      message: `O AFD recebido pula do NSR ${from} para o ${to}.`,
      action: `Tente sincronizar novamente. ${RETRY_ACTION}`
    })
    this.name = 'AfdGapError'
  }
}

export class DeviceCompanyMissingError extends ValidationError {
  constructor() {
    super({
      message: 'Os dados da empresa no relógio de ponto ainda não chegaram.',
      action:
        'Sincronize com o relógio de ponto e tente novamente. Os dados chegam a cada sincronização.'
    })
    this.name = 'DeviceCompanyMissingError'
  }
}
