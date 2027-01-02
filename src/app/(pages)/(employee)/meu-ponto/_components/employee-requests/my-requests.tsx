import { EmployeeRequestStatusBadge } from '@/app/components/blocks/employee-request-status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import {
  getEmployeeRequestNoteLabel,
  getEmployeeRequestTypeLabel
} from '@/app/utils/employee-request'

import { CancelRequestButton } from './cancel-request-button'
import type { TMyRequest } from './types'
import { MY_REQUESTS_TITLE_ID } from './utils'

export const MyRequests = ({
  requests,
  canRequest
}: {
  requests: TMyRequest[]
  // Without a punch reason for inclusion, a justification type released or a day off to swap, the days have no
  // menu
  canRequest: boolean
}) => (
  <section
    aria-labelledby={MY_REQUESTS_TITLE_ID}
    className="flex flex-col gap-3"
  >
    <h3
      id={MY_REQUESTS_TITLE_ID}
      tabIndex={-1}
      className="text-base font-medium outline-none"
    >
      Minhas solicitações
    </h3>
    {requests.length === 0 ? (
      <p className="text-sm text-muted-foreground">
        {canRequest
          ? 'Esqueceu uma batida ou precisa justificar uma ausência? Use o menu (…) do dia, nos registros do mês.'
          : 'Nenhuma solicitação enviada.'}
      </p>
    ) : (
      <Table aria-labelledby={MY_REQUESTS_TITLE_ID} stacked="narrow">
        <TableHeader>
          <TableRow>
            <TableHead>Solicitação</TableHead>
            <TableHead>Enviada em</TableHead>
            <TableHead>Situação</TableHead>
            <TableHead>
              <span className="sr-only">Ações</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((request) => (
            <TableRow key={request.id}>
              <TableHead scope="row" className="font-normal whitespace-normal">
                <span className="block font-medium">
                  {getEmployeeRequestTypeLabel(request.type)}
                </span>
                <span className="block">{request.subject}</span>
                {request.detail && (
                  <span className="block text-muted-foreground">
                    {request.detail}
                  </span>
                )}
                {request.note && (
                  <span className="block text-muted-foreground">
                    {getEmployeeRequestNoteLabel(request.type)}: {request.note}
                  </span>
                )}
              </TableHead>
              <TableCell label="Enviada em">{request.createdAt}</TableCell>
              <TableCell label="Situação" className="whitespace-normal">
                <div>
                  <EmployeeRequestStatusBadge status={request.status} />
                  {request.review && (
                    <span className="mt-1 block text-muted-foreground">
                      {[request.review.reviewerName, request.review.reviewedAt]
                        .filter(Boolean)
                        .join(', ')}
                      {request.review.note && (
                        <span className="block">
                          Motivo: {request.review.note}
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </TableCell>
              <TableCell>
                {request.status === 'pending' && (
                  <div className="flex justify-end">
                    <CancelRequestButton
                      id={request.id}
                      subject={request.subject}
                    />
                  </div>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )}
  </section>
)
