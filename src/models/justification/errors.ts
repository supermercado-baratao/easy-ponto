import { ValidationError } from '@/infra/errors'

export class BulkJustificationClosedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Essas datas estão num período fechado do banco de horas.',
      action:
        'Escolha datas depois do fechamento ou reabra o período para justificar esses dias.',
      cause
    })
    this.name = 'BulkJustificationClosedError'
  }
}

export class BulkJustificationEmptyError extends ValidationError {
  constructor(cause: string) {
    super({
      message:
        'Nenhum dos funcionários marcados pode receber essa justificativa.',
      action:
        'Confira as datas e as justificativas já registradas nelas, ou marque outros funcionários.',
      cause
    })
    this.name = 'BulkJustificationEmptyError'
  }
}
