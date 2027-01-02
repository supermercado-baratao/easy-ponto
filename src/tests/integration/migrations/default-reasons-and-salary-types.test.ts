import { beforeAll, describe, expect, test } from 'vitest'

import type { JustificationType } from '@/infra/database/types'
import { companyModel } from '@/models/company/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import type { TJustificationTypeUpdateData } from '@/models/justification-type/types'
import {
  DEFAULT_JUSTIFICATION_TYPES,
  type TJustificationEffect,
  type TVacationEffect
} from '@/models/justification-type/utils'
import { punchReasonModel } from '@/models/punch-reason/model'
import { DEFAULT_PUNCH_REASONS } from '@/models/punch-reason/utils'
import orchestrator from '@/tests/orchestrator'

const MIGRATION = '20261217185354_default-reasons-and-salary-types'

const NEW_REASONS = new Set([
  'Identificação errada',
  'Batida fora do trabalho',
  'Funcionário sem cadastro no relógio'
])

const NEW_TYPES = new Set([
  'Declaração de comparecimento',
  'Suspensão disciplinar',
  'Licença não remunerada'
])

const PREVIOUS_MEDICAL_DESCRIPTION =
  'Ausência por doença, comprovada por atestado médico ou odontológico que afasta o funcionário do trabalho, por dias ou horas. Não desconta do banco de horas. A declaração de comparecimento, que só informa o horário em que ele esteve na consulta, não é atestado.'

const PREVIOUS_LEGAL_DESCRIPTION =
  'Faltas permitidas por lei sem desconto (art. 473 da CLT), como casamento, falecimento de cônjuge, pais, avós, filhos, netos, irmãos ou dependente, doação de sangue, comparecimento à Justiça, até 2 dias para acompanhar consultas e exames da esposa ou companheira grávida, 1 dia por ano para acompanhar filho de até 6 anos em consulta médica e até 3 dias a cada 12 meses para exames preventivos de câncer. Use com o comprovante. Ausências fora desses casos são abono.'

// The text this migration wrote, since #361 changed the default
const MEDICAL_DESCRIPTION =
  'Ausência por doença, comprovada por atestado médico ou odontológico que afasta o funcionário do trabalho, por dias ou horas. Não desconta do banco de horas. A declaração de comparecimento, que só informa o horário em que ele esteve na consulta, não é atestado: use o tipo Declaração de comparecimento.'

// The text this migration wrote, since #319 changed the default
const LEGAL_DESCRIPTION =
  'Faltas permitidas por lei sem desconto (art. 473 da CLT), como casamento, falecimento de cônjuge, pais, avós, filhos, netos, irmãos ou dependente, doação de sangue, comparecimento à Justiça, até 2 dias para acompanhar consultas e exames da esposa ou companheira grávida, 1 dia por ano para acompanhar filho de até 6 anos em consulta médica, até 3 dias a cada 12 meses para exames preventivos de câncer, até 2 dias para o alistamento eleitoral, o tempo das exigências do serviço militar, os dias de prova do vestibular e o tempo da representação sindical em reunião oficial de organismo internacional. O mesário e quem serve à Justiça Eleitoral têm 2 dias de folga para cada dia de convocação (art. 98 da Lei 9.504/1997). Use com o comprovante. Ausências fora desses casos são abono.'

const PREVIOUS_DESCRIPTIONS = new Map([
  ['Atestado médico', PREVIOUS_MEDICAL_DESCRIPTION],
  ['Ausência legal', PREVIOUS_LEGAL_DESCRIPTION]
])

const toUpdateData = (
  type: JustificationType,
  description: string | null
): TJustificationTypeUpdateData => ({
  id: type.id,
  companyId: type.companyId,
  name: type.name,
  description,
  effect: type.effect as TJustificationEffect,
  vacationEffect: type.vacationEffect as TVacationEffect,
  countsAsAbsence: String(type.countsAsAbsence),
  requestable: 'false'
})

const compareNames = (a: string, b: string): number => a.localeCompare(b)

const getDefaultType = (
  name: string
): (typeof DEFAULT_JUSTIFICATION_TYPES)[number] =>
  DEFAULT_JUSTIFICATION_TYPES.find((type) => type.name === name)!

// Brings a company back to the defaults it had before the migration
const setPreviousDefaults = async (companyId: string): Promise<void> => {
  const [reasons, types] = await Promise.all([
    punchReasonModel.findManyByCompanyId(companyId),
    justificationTypeModel.findManyByCompanyId(companyId)
  ])
  for (const { id, name } of reasons) {
    if (NEW_REASONS.has(name)) {
      await punchReasonModel.remove({ id, companyId })
    }
  }
  for (const type of types) {
    if (NEW_TYPES.has(type.name)) {
      await justificationTypeModel.remove({ id: type.id, companyId })
      continue
    }
    await justificationTypeModel.update(
      toUpdateData(
        type,
        PREVIOUS_DESCRIPTIONS.get(type.name) ?? type.description
      )
    )
  }
}

let companyId: string
let editedCompanyId: string

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;[{ id: companyId }, { id: editedCompanyId }] = await Promise.all([
    companyModel.create(orchestrator.createCompanyData()),
    companyModel.create(orchestrator.createCompanyData())
  ])
  await Promise.all([
    setPreviousDefaults(companyId),
    setPreviousDefaults(editedCompanyId)
  ])

  const types =
    await justificationTypeModel.findManyByCompanyId(editedCompanyId)
  const legal = types.find(({ name }) => name === 'Ausência legal')!
  await justificationTypeModel.update(toUpdateData(legal, 'Texto da empresa'))
  await justificationTypeModel.create({
    companyId: editedCompanyId,
    name: 'suspensão disciplinar',
    description: 'Suspensão da empresa',
    effect: 'deduct'
  })
  await punchReasonModel.create({
    companyId: editedCompanyId,
    name: 'IDENTIFICAÇÃO ERRADA',
    description: 'Motivo da empresa',
    disregard: 'true'
  })

  await orchestrator.runMigration(MIGRATION)
})

describe('Default reasons and salary types migration', () => {
  test('Adds the new reasons and types to a company without them', async () => {
    const [reasons, types] = await Promise.all([
      punchReasonModel.findManyByCompanyId(companyId),
      justificationTypeModel.findManyByCompanyId(companyId)
    ])

    expect(reasons.map(({ name }) => name).toSorted(compareNames)).toEqual(
      DEFAULT_PUNCH_REASONS.map(({ name }) => name).toSorted(compareNames)
    )
    for (const name of NEW_REASONS) {
      const expected = DEFAULT_PUNCH_REASONS.find(
        (reason) => reason.name === name
      )!
      expect(reasons.find((reason) => reason.name === name)).toMatchObject({
        description: expected.description,
        inclusion: expected.inclusion,
        disregard: expected.disregard
      })
    }
    for (const name of NEW_TYPES) {
      const expected = getDefaultType(name)
      expect(types.find((type) => type.name === name)).toMatchObject({
        description: expected.description,
        effect: expected.effect,
        countsAsAbsence: expected.countsAsAbsence,
        requestable: false
      })
    }
  })

  test('Updates only the descriptions still holding the previous text', async () => {
    const [types, editedTypes] = await Promise.all([
      justificationTypeModel.findManyByCompanyId(companyId),
      justificationTypeModel.findManyByCompanyId(editedCompanyId)
    ])

    expect(
      types.find(({ name }) => name === 'Ausência legal')?.description
    ).toBe(LEGAL_DESCRIPTION)
    expect(
      types.find(({ name }) => name === 'Atestado médico')?.description
    ).toBe(MEDICAL_DESCRIPTION)
    expect(
      editedTypes.find(({ name }) => name === 'Ausência legal')?.description
    ).toBe('Texto da empresa')
  })

  test('Keeps the requestable flag of the existing types', async () => {
    const types = await justificationTypeModel.findManyByCompanyId(companyId)

    expect(types.filter(({ requestable }) => requestable)).toEqual([])
  })

  test('Keeps a reason and a type of the same name in another case', async () => {
    const [reasons, types] = await Promise.all([
      punchReasonModel.findManyByCompanyId(editedCompanyId),
      justificationTypeModel.findManyByCompanyId(editedCompanyId)
    ])

    expect(
      reasons.filter(
        ({ name }) => name.toLowerCase() === 'identificação errada'
      )
    ).toEqual([
      expect.objectContaining({
        name: 'IDENTIFICAÇÃO ERRADA',
        description: 'Motivo da empresa'
      })
    ])
    expect(
      types.filter(({ name }) => name.toLowerCase() === 'suspensão disciplinar')
    ).toEqual([
      expect.objectContaining({
        name: 'suspensão disciplinar',
        effect: 'deduct'
      })
    ])
  })
})
