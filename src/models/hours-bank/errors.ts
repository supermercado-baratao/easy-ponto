import { ValidationError } from '@/infra/errors'

export class HoursBankCloseError extends ValidationError {
  constructor(message: string) {
    super({
      message,
      action: 'Ajuste o período e tente novamente.'
    })
    this.name = 'HoursBankCloseError'
  }
}

export class HoursBankReopenError extends ValidationError {
  constructor() {
    super({
      message: 'Só o último período fechado pode ser reaberto.',
      action: 'Reabra antes os períodos fechados depois dele.'
    })
    this.name = 'HoursBankReopenError'
  }
}

export class HoursBankAdjustmentClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Esse ajuste está num período fechado.',
      action: 'Reabra o período para mudar o ajuste.'
    })
    this.name = 'HoursBankAdjustmentClosedError'
  }
}

export class HoursBankTerminationClosedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'A rescisão do funcionário está num período fechado.',
      action: 'Reabra o período para mudar a rescisão.',
      cause
    })
    this.name = 'HoursBankTerminationClosedError'
  }
}

export class HoursBankTerminationOutdatedError extends ValidationError {
  constructor(message: string) {
    super({
      message,
      action:
        'Recalcule ou mantenha a rescisão no relatório de horas e tente novamente.'
    })
    this.name = 'HoursBankTerminationOutdatedError'
  }
}

export class HoursBankStartError extends ValidationError {
  constructor() {
    super({
      message:
        'O banco de horas só pode ser iniciado antes do primeiro fechamento.',
      action:
        'Reabra os períodos fechados para iniciar o banco de horas em outra data.'
    })
    this.name = 'HoursBankStartError'
  }
}

export class BankStatementEmptyError extends ValidationError {
  constructor() {
    super({
      message: 'Não há funcionários no banco de horas do período.',
      action: 'Escolha outro período.'
    })
    this.name = 'BankStatementEmptyError'
  }
}

export class HoursBankPaymentClosedError extends ValidationError {
  constructor() {
    super({
      message: 'Esse pagamento está num período fechado.',
      action: 'Reabra o período para mudar o pagamento.'
    })
    this.name = 'HoursBankPaymentClosedError'
  }
}

export class HoursBankPaymentNotStartedError extends ValidationError {
  constructor() {
    super({
      message:
        'O saldo só pode ser pago depois do início ou de um fechamento do banco de horas.',
      action:
        'Inicie o banco de horas ou feche um período no relatório de horas.'
    })
    this.name = 'HoursBankPaymentNotStartedError'
  }
}
