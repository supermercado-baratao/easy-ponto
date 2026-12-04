import { dayjs } from '@/infra/dayjs'
import { ValidationError } from '@/infra/errors'

export class RecordDiscardNotDismissedError extends ValidationError {
  constructor(cause: string) {
    super({
      message: 'Só os dados de um funcionário desligado podem ser descartados.',
      action: 'Informe o desligamento em Funcionários antes de descartá-los.',
      cause
    })
    this.name = 'RecordDiscardNotDismissedError'
  }
}

export class RecordRetentionActiveError extends ValidationError {
  constructor({
    retentionEndDate,
    cause
  }: {
    retentionEndDate: string | null
    cause: string
  }) {
    super(
      retentionEndDate === null
        ? {
            message:
              'O prazo de guarda dos registros de ponto não pode ser calculado sem a data do desligamento.',
            action: 'Informe a data do desligamento em Funcionários.',
            cause
          }
        : {
            message: `Os registros de ponto do funcionário devem ser guardados até ${dayjs(retentionEndDate).format('DD/MM/YYYY')}.`,
            action: 'Eles podem ser descartados a partir do dia seguinte.',
            cause
          }
    )
    this.name = 'RecordRetentionActiveError'
  }
}
