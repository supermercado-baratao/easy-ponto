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
  getVacationEffectLabel
} from '@/models/justification-type/utils'

import { JustificationTypeSheet } from './justification-type-sheet/justification-type-sheet'
import { RemoveJustificationTypeButton } from './remove-justification-type-button/remove-justification-type-button'

export const JustificationTypesTable = ({
  types,
  canEdit
}: {
  types: JustificationType[]
  canEdit: boolean
}) => (
  <Table aria-label="Tipos de justificativa">
    <TableHeader>
      <TableRow>
        <TableHead>Nome</TableHead>
        <TableHead>Efeito</TableHead>
        <TableHead>Efeito nas férias</TableHead>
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
              <span className="block text-muted-foreground">
                {type.description}
              </span>
            )}
          </TableHead>
          <TableCell>{getEffectLabel(type.effect)}</TableCell>
          <TableCell>{getVacationEffectLabel(type.vacationEffect)}</TableCell>
          <TableCell>
            {type.countsAsAbsence ? 'Conta como ausência' : 'Não conta'}
          </TableCell>
          <TableCell>
            {type.requestable ? 'Liberado' : 'Não liberado'}
          </TableCell>
          {canEdit && (
            <TableCell>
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
