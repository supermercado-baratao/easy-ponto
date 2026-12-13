import { NotFoundError, ValidationError } from '@/infra/errors'

export class TimeSheetSignatureMonthNotEndedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Esse mês ainda não terminou.',
      action: 'Envie o espelho para assinatura depois do último dia do mês.',
      cause
    })
    this.name = 'TimeSheetSignatureMonthNotEndedError'
  }
}

export class TimeSheetSignatureNoEmployeesError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Nenhum dos funcionários escolhidos pode receber o espelho.',
      action:
        'Escolha funcionários com acesso ao Meu Ponto e com o espelho do mês ainda não enviado.',
      cause
    })
    this.name = 'TimeSheetSignatureNoEmployeesError'
  }
}

export class TimeSheetSignatureNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({
      message: 'O espelho desse mês não foi enviado para você assinar.',
      action: 'Atualize a página para ver os espelhos enviados.',
      cause
    })
    this.name = 'TimeSheetSignatureNotFoundError'
  }
}

export class TimeSheetSignatureAnsweredError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Você já concordou com o espelho desse mês.',
      action: 'Atualize a página para ver o espelho como está agora.',
      cause
    })
    this.name = 'TimeSheetSignatureAnsweredError'
  }
}

export class TimeSheetSignatureChangedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'O espelho desse mês mudou depois que você abriu a página.',
      action:
        'Atualize a página e confira o espelho de novo antes de responder.',
      cause
    })
    this.name = 'TimeSheetSignatureChangedError'
  }
}
