import { dayjs } from '@/infra/dayjs'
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

export class SynchronizationPeriodBeforeStartError extends ValidationError {
  constructor(syncStartDate: string) {
    super({
      message: 'O período começa antes da data de início da sincronização.',
      action: `Escolha um período a partir de ${dayjs(syncStartDate).format('DD/MM/YYYY')} ou altere a data de início em Configurações.`
    })
    this.name = 'SynchronizationPeriodBeforeStartError'
  }
}

export class SynchronizationPeriodFutureError extends ValidationError {
  constructor() {
    super({
      message: 'O período termina depois de hoje.',
      action: 'Escolha uma data final até hoje.'
    })
    this.name = 'SynchronizationPeriodFutureError'
  }
}

export class SynchronizationAgentOfflineError extends KnownError {
  constructor() {
    super({
      message: 'O agente de sincronização não está conectado.',
      action:
        'Confira se o computador da loja está ligado e com internet e se o agente está rodando. As batidas chegam na próxima sincronização automática.',
      statusCode: 503
    })
    this.name = 'SynchronizationAgentOfflineError'
  }
}

export class SynchronizationRequestError extends KnownError {
  constructor(cause: unknown) {
    super({
      message: 'Não foi possível avisar o agente de sincronização.',
      action:
        'Tente novamente em alguns minutos. As batidas chegam na próxima sincronização automática.',
      statusCode: 503,
      cause
    })
    this.name = 'SynchronizationRequestError'
  }
}

export class RealtimeNotConfiguredError extends KnownError {
  constructor() {
    super({
      message:
        'A sincronização sob demanda não está configurada no Easy Ponto.',
      action:
        'O agente continua sincronizando no intervalo automático. Para ativá-la, defina ABLY_API_KEY no Easy Ponto.',
      statusCode: 501
    })
    this.name = 'RealtimeNotConfiguredError'
  }
}

export class AfdFileSerialNumberMissingError extends ValidationError {
  constructor() {
    super({
      message: 'O número de série do relógio da empresa ainda não é conhecido.',
      action:
        'O agente de sincronização salva o número na primeira sincronização com o relógio. Sincronize uma vez e importe o arquivo de novo.'
    })
    this.name = 'AfdFileSerialNumberMissingError'
  }
}

export class AfdFileSerialNumberMismatchError extends ValidationError {
  constructor({ saved, typed }: { saved: string; typed: string }) {
    super({
      message: 'O número de série digitado não é o do relógio da empresa.',
      action:
        'Importe só o AFD exportado do relógio da empresa e digite o número de série mostrado. A troca do relógio ainda não é suportada.',
      cause: `Saved serial number ${saved}, typed ${typed}`
    })
    this.name = 'AfdFileSerialNumberMismatchError'
  }
}

// Checked in the browser, before anything is sent, so it points to the line of the file
export class InvalidAfdFileError extends ValidationError {
  constructor(lineNumber: number) {
    super({
      message: `A linha ${lineNumber} do arquivo não é um registro do AFD.`,
      action:
        'Importe o AFD do relógio como ele foi exportado, sem alterações. Nenhuma batida foi salva.'
    })
    this.name = 'InvalidAfdFileError'
  }
}

export class InvalidAfdRecordError extends ValidationError {
  constructor() {
    super({
      message: 'O arquivo tem uma linha que não é um registro do AFD.',
      action:
        'Importe o AFD do relógio como ele foi exportado, sem alterações. As batidas desta parte do arquivo não foram salvas.'
    })
    this.name = 'InvalidAfdRecordError'
  }
}

export class EmptyAfdFileError extends ValidationError {
  constructor() {
    super({
      message: 'O arquivo não tem nenhum registro do AFD.',
      action: 'Confira se o arquivo escolhido é o AFD exportado do relógio.'
    })
    this.name = 'EmptyAfdFileError'
  }
}
