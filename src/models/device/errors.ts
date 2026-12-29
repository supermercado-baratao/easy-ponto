import { KnownError, NotFoundError, ValidationError } from '@/infra/errors'

import type { TDeviceIdentifier } from './types'

const CHECK_DEVICE_ACTION =
  'Confira se o relógio de ponto está ligado e conectado à rede e se o endereço IP em Configurações está correto.'

export class DeviceNotConfiguredError extends ValidationError {
  constructor() {
    super({
      message: 'O relógio de ponto não está cadastrado.',
      action: 'Cadastre o relógio de ponto em Configurações.'
    })
    this.name = 'DeviceNotConfiguredError'
  }
}

export class DeviceNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({
      message: 'O relógio de ponto não foi encontrado.',
      action:
        'Atualize a página: ele pode ter sido desativado em Configurações.',
      cause
    })
    this.name = 'DeviceNotFoundError'
  }
}

export class DeviceConnectionMissingError extends ValidationError {
  constructor(name: string) {
    super({
      message: `Faltam os dados de conexão do relógio ${name}.`,
      action:
        'Edite o relógio, preencha o endereço IP, o login e a senha e reative-o.'
    })
    this.name = 'DeviceConnectionMissingError'
  }
}

export class DeviceNameTakenError extends ValidationError {
  constructor(name: string) {
    super({
      message: `Outro relógio ativo já se chama ${name}.`,
      action: 'Mude o nome de um deles e tente novamente.'
    })
    this.name = 'DeviceNameTakenError'
  }
}

// Two devices at the same address would be the same one, so its punches would come twice (#346)
export class DeviceAddressTakenError extends ValidationError {
  constructor(name: string) {
    super({
      message: `O relógio ${name} já usa este endereço IP.`,
      action: 'Corrija o endereço ou desative o outro relógio antes.'
    })
    this.name = 'DeviceAddressTakenError'
  }
}

export class UnsupportedDeviceModelError extends ValidationError {
  constructor(model: string) {
    super({
      message: 'O modelo do relógio de ponto não é suportado.',
      action: 'Escolha um dos modelos disponíveis em Configurações.',
      cause: `Device model ${model} has no adapter`
    })
    this.name = 'UnsupportedDeviceModelError'
  }
}

export class DeviceAuthenticationError extends KnownError {
  constructor(cause: unknown) {
    super({
      message: 'O login ou a senha do relógio de ponto estão incorretos.',
      action: 'Corrija o login e a senha em Configurações e tente novamente.',
      statusCode: 401,
      cause
    })
    this.name = 'DeviceAuthenticationError'
  }
}

export class DeviceUnreachableError extends KnownError {
  constructor(cause: unknown) {
    super({
      message: 'O relógio de ponto não foi encontrado na rede.',
      action: CHECK_DEVICE_ACTION,
      statusCode: 503,
      cause
    })
    this.name = 'DeviceUnreachableError'
  }
}

export class DeviceTimeoutError extends KnownError {
  constructor(cause: unknown) {
    super({
      message: 'O relógio de ponto demorou demais para responder.',
      action: CHECK_DEVICE_ACTION,
      statusCode: 504,
      cause
    })
    this.name = 'DeviceTimeoutError'
  }
}

export class DeviceResponseError extends KnownError {
  constructor(cause: unknown) {
    super({
      message: 'O relógio de ponto respondeu de um jeito inesperado.',
      action:
        'Confira se o modelo escolhido em Configurações é o do relógio de ponto e tente novamente.',
      statusCode: 502,
      cause
    })
    this.name = 'DeviceResponseError'
  }
}

// The device answers the user commands without a result, so the adapter reads the user back (#231)
export class DeviceUserNotSavedError extends KnownError {
  constructor(cause: unknown) {
    super({
      message: 'O relógio de ponto não gravou o funcionário.',
      action:
        'Confira o nome, o PIS ou o CPF e a matrícula do funcionário e envie de novo. Se o erro continuar, cadastre-o no próprio relógio.',
      statusCode: 502,
      cause
    })
    this.name = 'DeviceUserNotSavedError'
  }
}

export class DeviceUserDocumentMissingError extends KnownError {
  constructor(identifier: TDeviceIdentifier) {
    const label = identifier === 'cpf' ? 'CPF' : 'PIS'
    super({
      message: `O relógio de ponto identifica os funcionários pelo ${label}, e falta o ${label} deste funcionário.`,
      action: `Preencha o ${label} em Funcionários e peça de novo.`,
      statusCode: 400
    })
    this.name = 'DeviceUserDocumentMissingError'
  }
}

export class DeviceUserNotRemovedError extends KnownError {
  constructor(cause: unknown) {
    super({
      message: 'O relógio de ponto não removeu o funcionário.',
      action:
        'Tente remover de novo. Se o erro continuar, remova o funcionário no próprio relógio.',
      statusCode: 502,
      cause
    })
    this.name = 'DeviceUserNotRemovedError'
  }
}

// The device answers the employer command without a result too, so the adapter reads the employer back (#270)
export class DeviceCompanyNotSavedError extends KnownError {
  constructor(cause: unknown) {
    super({
      message: 'O relógio de ponto não gravou os dados da empresa.',
      action:
        'Confira os dados da empresa e envie de novo. Se o erro continuar, cadastre o empregador no próprio relógio.',
      statusCode: 502,
      cause
    })
    this.name = 'DeviceCompanyNotSavedError'
  }
}
