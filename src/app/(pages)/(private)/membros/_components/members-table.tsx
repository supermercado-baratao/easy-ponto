import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { getRoleLabel } from '@/app/utils/member-role'
import type { TMember, TMemberActor } from '@/models/member/types'
import { canManageMember } from '@/models/member/utils'

import { MemberActionsMenu } from './member-actions/member-actions-menu'

export const MembersTable = ({
  members,
  actor
}: {
  members: TMember[]
  actor: TMemberActor
}) => (
  <Table stacked="narrow" aria-label="Membros">
    <TableHeader>
      <TableRow>
        <TableHead>Nome</TableHead>
        <TableHead>E-mail</TableHead>
        <TableHead>Papel</TableHead>
        <TableHead>
          <span className="sr-only">Ações</span>
        </TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {members.map((member) => (
        <TableRow key={member.id}>
          <TableHead scope="row" className="font-normal">
            {member.name}
            {member.userId === actor.userId && (
              <span className="text-muted-foreground"> (você)</span>
            )}
          </TableHead>
          <TableCell label="E-mail">{member.email}</TableCell>
          <TableCell label="Papel">{getRoleLabel(member.role)}</TableCell>
          <TableCell corner>
            <div className="flex justify-end">
              {canManageMember(actor, member) && (
                <MemberActionsMenu member={member} actor={actor} />
              )}
            </div>
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
)
