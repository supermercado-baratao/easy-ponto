import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import type { PunchReason } from '@/infra/database/types'
import { getTreatmentsLabel } from '@/models/punch-reason/utils'

import { PunchReasonSheet } from './punch-reason-sheet/punch-reason-sheet'
import { RemovePunchReasonButton } from './remove-punch-reason-button/remove-punch-reason-button'

export const PunchReasonsTable = ({
  reasons,
  canEdit
}: {
  reasons: PunchReason[]
  canEdit: boolean
}) => (
  <Table aria-label="Motivos de batida">
    <TableHeader>
      <TableRow>
        <TableHead>Nome</TableHead>
        <TableHead>Usar para</TableHead>
        {canEdit && (
          <TableHead>
            <span className="sr-only">Ações</span>
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
    <TableBody>
      {reasons.map((reason) => (
        <TableRow key={reason.id}>
          <TableHead scope="row" className="font-normal whitespace-normal">
            <span className="block">{reason.name}</span>
            {reason.description && (
              <span className="block text-muted-foreground">
                {reason.description}
              </span>
            )}
          </TableHead>
          <TableCell>{getTreatmentsLabel(reason)}</TableCell>
          {canEdit && (
            <TableCell>
              <div className="flex justify-end gap-1">
                <PunchReasonSheet
                  reason={reason}
                  defaultValues={{
                    id: reason.id,
                    name: reason.name,
                    description: reason.description ?? '',
                    inclusion: String(reason.inclusion),
                    disregard: String(reason.disregard)
                  }}
                />
                <RemovePunchReasonButton reason={reason} />
              </div>
            </TableCell>
          )}
        </TableRow>
      ))}
    </TableBody>
  </Table>
)
