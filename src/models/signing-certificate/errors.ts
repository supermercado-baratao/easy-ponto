import { toWallClock } from '@/infra/dayjs'
import { ValidationError } from '@/infra/errors'

export class SigningCertificateNotFoundError extends ValidationError {
  constructor() {
    super({
      message: 'A empresa não tem um certificado digital para assinar o AEJ.',
      action:
        'Envie o certificado A1 (e-CPF ou e-CNPJ da ICP-Brasil) em Configurações.'
    })
    this.name = 'SigningCertificateNotFoundError'
  }
}

export class SigningCertificateExpiredError extends ValidationError {
  constructor(validUntil: Date) {
    super({
      message: `O certificado digital venceu em ${toWallClock(validUntil).format('DD/MM/YYYY')}.`,
      action: 'Envie o certificado renovado em Configurações.'
    })
    this.name = 'SigningCertificateExpiredError'
  }
}
