import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import type { JustificationType } from '@/infra/database/types'
import {
  getEffectLabel,
  getVacationEffectLabel,
  splitDescription
} from '@/models/justification-type/utils'

import { JustificationTypeSheet } from './justification-type-sheet/justification-type-sheet'
import { RemoveJustificationTypeButton } from './remove-justification-type-button/remove-justification-type-button'

const TypeDescription = ({
  name,
  description
}: {
  name: string
  description: string
}) => {
  const { summary, details } = splitDescription(description)
  return (
    <div className="text-muted-foreground">
      <p>{summary}</p>
      {details && (
        <details>
          <summary className="w-fit cursor-pointer underline underline-offset-4">
            Ver detalhes
            <span className="sr-only"> de {name}</span>
          </summary>
          <p className="mt-1 max-w-prose">{details}</p>
        </details>
      )}
    </div>
  )
}

export const JustificationTypesTable = ({
  types,
  canEdit
}: {
  types: JustificationType[]
  canEdit: boolean
}) => (
  <Table stacked="wide" aria-label="Tipos de justificativa">
    <TableHeader>
      <TableRow>
        <TableHead>Nome</TableHead>
        <TableHead>Efeito</TableHead>
        <TableHead>Absenteísmo</TableHead>
        <TableHead>Solicitação</TableHead>
        {canEdit && (
          <TableHead>
            <span className="sr-only">Ações</span>
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
    <TableBody>
      {types.map((type) => (
        <TableRow key={type.id}>
          <TableHead scope="row" className="font-normal whitespace-normal">
            <span className="block">{type.name}</span>
            {type.description && (
              <TypeDescription
                name={type.name}
                description={type.description}
              />
            )}
          </TableHead>
          <TableCell label="Efeito">
            <span className="block">{getEffectLabel(type.effect)}</span>
            {type.vacationEffect !== 'none' && (
              <span className="block text-muted-foreground">
                {`Férias: ${getVacationEffectLabel(type.vacationEffect).toLowerCase().replace('inss', 'INSS')}`}
              </span>
            )}
          </TableCell>
          <TableCell label="Absenteísmo">
            {type.countsAsAbsence ? 'Conta como ausência' : 'Não conta'}
          </TableCell>
          <TableCell label="Solicitação">
            {type.requestable ? 'Liberado' : 'Não liberado'}
          </TableCell>
          {canEdit && (
            <TableCell corner>
              <div className="flex justify-end gap-1">
                <JustificationTypeSheet
                  type={type}
                  defaultValues={{
                    id: type.id,
                    name: type.name,
                    description: type.description ?? '',
                    effect: type.effect,
                    vacationEffect: type.vacationEffect,
                    countsAsAbsence: String(type.countsAsAbsence),
                    requestable: String(type.requestable)
                  }}
                />
                <RemoveJustificationTypeButton type={type} />
              </div>
            </TableCell>
          )}
        </TableRow>
      ))}
    </TableBody>
  </Table>
)
