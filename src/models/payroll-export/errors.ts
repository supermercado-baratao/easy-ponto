import { ValidationError } from '@/infra/errors'

import type { TPayrollExportIssues } from './types'

export class PayrollExportIncompleteError extends ValidationError {
  constructor(issues: TPayrollExportIssues) {
    super({
      message:
        'Há valores do período sem o nº na folha do funcionário ou sem o código do evento.',
      action:
        'Informe o nº na folha no cadastro do funcionário e o código do evento em "Códigos da folha", e exporte de novo.',
      cause: issues
    })
    this.name = 'PayrollExportIncompleteError'
  }
}
