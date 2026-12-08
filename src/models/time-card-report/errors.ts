import { ValidationError } from '@/infra/errors'

import { MAX_REPORT_FILE_MEGABYTES } from './utils'

export class InvalidExcelFileError extends ValidationError {
  constructor(cause: Error) {
    super({
      message: 'O arquivo Excel não está no formato esperado.',
      action:
        'Verifique se o relatório foi gerado contendo os parâmetros necessários ou entre em contato com o suporte.',
      cause
    })
    this.name = 'InvalidExcelFileError'
  }
}

// A shift pattern day holds up to 3 pairs, so a schedule with more can't become a pattern
export class ReportSchedulePairsError extends ValidationError {
  constructor(employeeName: string) {
    super({
      message: `O horário de trabalho de ${employeeName} tem mais de 3 pares de entrada e saída num dia.`,
      action:
        'O Easy Ponto aceita até 3 pares por dia. Ajuste o horário no sistema de origem e gere o relatório de novo.'
    })
    this.name = 'ReportSchedulePairsError'
  }
}

export class ReportFileTooLargeError extends ValidationError {
  constructor() {
    super({
      message: `O relatório passa do limite de ${MAX_REPORT_FILE_MEGABYTES} MB.`,
      action: 'Gere o relatório em períodos menores e importe um de cada vez.'
    })
    this.name = 'ReportFileTooLargeError'
  }
}
