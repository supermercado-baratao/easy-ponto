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

// The agent reaches the device by the IP of the credentials, so another number is either a swap or a wrong
// IP, which only the editor can tell apart (#208)
export class DeviceSwapPendingError extends ValidationError {
  constructor({
    name,
    current,
    received
  }: {
    name: string
    current: string | null
    received: string
  }) {
    super({
      message: current
        ? `O agente encontrou outro relógio de ponto no endereço de ${name}: o número de fabricação cadastrado é ${current}, e o relógio respondeu ${received}.`
        : `O agente encontrou no endereço de ${name} um relógio que a empresa já usou, de número de fabricação ${received}.`,
      action:
        'Se o relógio foi trocado, confirme a troca em Configurações. Se não, confira o endereço IP do relógio.'
    })
    this.name = 'DeviceSwapPendingError'
  }
}

export class DeviceSerialNumberTakenError extends ValidationError {
  constructor({
    name,
    other,
    serialNumber
  }: {
    name: string
    other: string
    serialNumber: string
  }) {
    super({
      message: `O endereço de ${name} leva ao relógio ${other}, de número de fabricação ${serialNumber}, que já está cadastrado.`,
      action: `Corrija o endereço IP de ${name} em Configurações ou desative um dos dois.`
    })
    this.name = 'DeviceSerialNumberTakenError'
  }
}

export class DeviceSwapNotPendingError extends ValidationError {
  constructor() {
    super({
      message: 'Nenhuma troca de relógio está esperando confirmação.',
      action: 'Recarregue a página para ver o relógio atual.'
    })
    this.name = 'DeviceSwapNotPendingError'
  }
}

// The runner sends the device before the records, so a run without one was started by another client
export class SynchronizationDeviceMissingError extends ValidationError {
  constructor(id: string) {
    super({
      message: 'A sincronização recebeu as batidas antes do relógio.',
      action: `Atualize o agente de sincronização. ${RETRY_ACTION}`,
      cause: `Synchronization ${id} has no device`
    })
    this.name = 'SynchronizationDeviceMissingError'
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
        'Eles chegam com a primeira sincronização do agente de sincronização da loja. Até lá, preencha os dados da empresa, salve e envie para o relógio.'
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
      message:
        'O número de fabricação do relógio da empresa ainda não é conhecido.',
      action:
        'O agente de sincronização salva o número na primeira sincronização com o relógio. Sincronize uma vez e importe o arquivo de novo.'
    })
    this.name = 'AfdFileSerialNumberMissingError'
  }
}

export class AfdFileSerialNumberUnknownError extends ValidationError {
  constructor(typed: string) {
    super({
      message:
        'O número de fabricação digitado não é o de nenhum relógio da empresa.',
      action:
        'Importe só o AFD de um relógio da empresa e digite um dos números de fabricação mostrados. Um relógio novo é registrado na sincronização pelo agente.',
      cause: `Typed serial number ${typed}`
    })
    this.name = 'AfdFileSerialNumberUnknownError'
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

// The marker moves over every record received, so a punch that can't be read would be lost in silence (#340)
export class UnknownAfdPunchError extends ValidationError {
  constructor(nsr: number) {
    super({
      message: `O relógio enviou uma batida em um formato que o Easy Ponto não conhece (NSR ${nsr}).`,
      action: RETRY_ACTION
    })
    this.name = 'UnknownAfdPunchError'
  }
}

export class AfdLayoutError extends ValidationError {
  constructor() {
    super({
      message:
        'O relógio identifica os funcionários pelo CPF, e o AFD está no formato antigo, com o PIS.',
      action:
        'Exporte o AFD do relógio no formato da Portaria 671 e importe de novo. Nenhuma batida foi salva.'
    })
    this.name = 'AfdLayoutError'
  }
}

const listFormat = new Intl.ListFormat('pt-BR', { type: 'conjunction' })

export class DeviceUserWithoutCpfError extends ValidationError {
  constructor(names: string[]) {
    super({
      message: `O relógio identifica os funcionários pelo CPF, e falta o CPF de ${listFormat.format(names)} no Easy Ponto.`,
      action:
        'Preencha o CPF em Funcionários e sincronize de novo. Nenhuma batida foi salva.'
    })
    this.name = 'DeviceUserWithoutCpfError'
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

export class ImportReviewOutdatedError extends ValidationError {
  constructor() {
    super({
      message: 'Os dados mudaram depois da revisão, e nada foi importado.',
      action: 'Revise a importação de novo antes de confirmar.'
    })
    this.name = 'ImportReviewOutdatedError'
  }
}
