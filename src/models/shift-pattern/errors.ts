import { NotFoundError, ValidationError } from '@/infra/errors'

export class ShiftPatternNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({ message: 'A escala não foi encontrada.', cause })
    this.name = 'ShiftPatternNotFoundError'
  }
}

export class ShiftPatternVersionNotFoundError extends NotFoundError {
  constructor(cause: string) {
    super({ message: 'A versão da escala não foi encontrada.', cause })
    this.name = 'ShiftPatternVersionNotFoundError'
  }
}

export class LastShiftPatternVersionError extends ValidationError {
  constructor(name: string) {
    super({
      message: `A escala ${name} tem só esta versão.`,
      action: 'Cadastre outra versão antes ou remova a escala.'
    })
    this.name = 'LastShiftPatternVersionError'
  }
}

export class ShiftPatternInUseError extends ValidationError {
  constructor(name: string, count: number) {
    super({
      message:
        count === 1
          ? `A escala ${name} está vinculada a 1 funcionário.`
          : `A escala ${name} está vinculada a ${count} funcionários.`,
      action:
        'Remova os vínculos em Funcionários antes: o histórico deles depende da escala.'
    })
    this.name = 'ShiftPatternInUseError'
  }
}

export class AssignmentsAfterShiftPatternEndError extends ValidationError {
  constructor(count: number) {
    super({
      message:
        count === 1
          ? '1 vínculo com a escala começa depois do fim.'
          : `${count} vínculos com a escala começam depois do fim.`,
      action:
        'Remova esses vínculos em Funcionários ou escolha um fim a partir do início deles.'
    })
    this.name = 'AssignmentsAfterShiftPatternEndError'
  }
}

// The links keep their cycle day, which a weekly pattern reads by the weekday, so their days off would move (#299)
export class ShiftPatternKindInUseError extends ValidationError {
  constructor(name: string) {
    super({
      message: `A escala ${name} já tem funcionários vinculados, e trocar o tipo mudaria as folgas deles.`,
      action: 'Duplique a escala e cadastre a cópia com o outro tipo.'
    })
    this.name = 'ShiftPatternKindInUseError'
  }
}
