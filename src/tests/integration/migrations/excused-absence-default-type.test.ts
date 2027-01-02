import { beforeAll, describe, expect, test } from 'vitest'

import type { JustificationType } from '@/infra/database/types'
import { companyModel } from '@/models/company/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import {
  DEFAULT_JUSTIFICATION_TYPES,
  type TJustificationEffect,
  type TVacationEffect
} from '@/models/justification-type/utils'
import orchestrator from '@/tests/orchestrator'

const MIGRATION = '20261222201307_excused-absence-default-type'
// #361 changed the same descriptions again, so both are needed to reach the current defaults
const LATER_MIGRATION =
  '20270102015449_generic-clock-reason-and-type-descriptions'

const NEW_TYPE = 'Falta justificada'

const PREVIOUS_DESCRIPTIONS = new Map([
  [
    'Abono',
    'Ausência perdoada pela empresa, sem desconto no banco de horas, quando a lei não garante o direito. Por exemplo, o falecimento de um parente distante ou uma liberação mais cedo. Escreva o motivo na observação da justificativa.'
  ],
  [
    'Ausência legal',
    'Faltas permitidas por lei sem desconto (art. 473 da CLT), como casamento, falecimento de cônjuge, pais, avós, filhos, netos, irmãos ou dependente, doação de sangue, comparecimento à Justiça, até 2 dias para acompanhar consultas e exames da esposa ou companheira grávida, 1 dia por ano para acompanhar filho de até 6 anos em consulta médica, até 3 dias a cada 12 meses para exames preventivos de câncer, até 2 dias para o alistamento eleitoral, o tempo das exigências do serviço militar, os dias de prova do vestibular e o tempo da representação sindical em reunião oficial de organismo internacional. O mesário e quem serve à Justiça Eleitoral têm 2 dias de folga para cada dia de convocação (art. 98 da Lei 9.504/1997). Use com o comprovante. Ausências fora desses casos são abono.'
  ]
])

const getDefaultType = (
  name: string
): (typeof DEFAULT_JUSTIFICATION_TYPES)[number] =>
  DEFAULT_JUSTIFICATION_TYPES.find((type) => type.name === name)!

const setDescription = async (
  type: JustificationType,
  description: string
): Promise<void> => {
  await justificationTypeModel.update({
    id: type.id,
    companyId: type.companyId,
    name: type.name,
    description,
    effect: type.effect as TJustificationEffect,
    vacationEffect: type.vacationEffect as TVacationEffect,
    countsAsAbsence: String(type.countsAsAbsence),
    requestable: String(type.requestable)
  })
}

// Brings a company back to the defaults it had before the migration
const setPreviousDefaults = async (companyId: string): Promise<void> => {
  const types = await justificationTypeModel.findManyByCompanyId(companyId)
  for (const type of types) {
    if (type.name === NEW_TYPE) {
      await justificationTypeModel.remove({ id: type.id, companyId })
      continue
    }
    const description = PREVIOUS_DESCRIPTIONS.get(type.name)
    if (description) {
      await setDescription(type, description)
    }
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
  await setDescription(
    types.find(({ name }) => name === 'Abono')!,
    'Texto da empresa'
  )
  await justificationTypeModel.create({
    companyId: editedCompanyId,
    name: 'FALTA JUSTIFICADA',
    description: 'Falta da empresa',
    effect: 'deduct'
  })

  await orchestrator.runMigration(MIGRATION)
  await orchestrator.runMigration(LATER_MIGRATION)
})

describe('Excused absence default type migration', () => {
  test('Adds the type to a company without it', async () => {
    const types = await justificationTypeModel.findManyByCompanyId(companyId)
    const { name, description, effect, vacationEffect, countsAsAbsence } =
      getDefaultType(NEW_TYPE)

    expect(types.filter((type) => type.name === name)).toEqual([
      expect.objectContaining({
        description,
        effect,
        vacationEffect,
        countsAsAbsence,
        requestable: false
      })
    ])
  })

  test('Updates only the descriptions still holding the previous text', async () => {
    const [types, editedTypes] = await Promise.all([
      justificationTypeModel.findManyByCompanyId(companyId),
      justificationTypeModel.findManyByCompanyId(editedCompanyId)
    ])

    for (const name of PREVIOUS_DESCRIPTIONS.keys()) {
      expect(types.find((type) => type.name === name)?.description).toBe(
        getDefaultType(name).description
      )
    }
    expect(editedTypes.find(({ name }) => name === 'Abono')?.description).toBe(
      'Texto da empresa'
    )
    expect(
      editedTypes.find(({ name }) => name === 'Ausência legal')?.description
    ).toBe(getDefaultType('Ausência legal').description)
  })

  test('Keeps a type of the same name in another case', async () => {
    const types =
      await justificationTypeModel.findManyByCompanyId(editedCompanyId)

    expect(
      types.filter(({ name }) => name.toLowerCase() === 'falta justificada')
    ).toEqual([
      expect.objectContaining({
        name: 'FALTA JUSTIFICADA',
        description: 'Falta da empresa',
        effect: 'deduct'
      })
    ])
  })
})
