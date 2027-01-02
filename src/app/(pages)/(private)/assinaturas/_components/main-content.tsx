import { Header } from '@/app/components/blocks/header'
import { MonthNavigation } from '@/app/components/blocks/month-navigation'
import { TimeSheetSignatureStatusBadge } from '@/app/components/blocks/time-sheet-signature-status-badge'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { SIGNATURES_PATH } from '@/app/utils/time-sheet-signature'

import { SendForm } from './send-form'
import type { TSignaturesPageData } from './types'

const TABLE_TITLE_ID = 'signatures-title'

export const MainContent = ({
  month,
  ended,
  sendableFrom,
  canEdit,
  rows
}: TSignaturesPageData) => {
  const sendable = rows
    .filter(({ hasAccount, status }) => hasAccount && status === 'not-sent')
    .map(({ user }) => user)
  return (
    <>
      <Header title="Assinaturas do Espelho" />
      <_MainContent className="flex flex-col gap-6">
        <p className="max-w-3xl text-sm text-muted-foreground">
          O espelho de ponto de um mês que terminou, enviado aos funcionários
          para que concordem ou discordem dele em Meu Ponto. A resposta guarda o
          momento, o endereço IP e o navegador de quem respondeu. Se as batidas,
          as justificativas ou os totais do mês mudarem depois da resposta, o
          mês volta para assinatura.
        </p>
        <MonthNavigation month={month} path={SIGNATURES_PATH} />
        {!ended && (
          <p role="status" className="text-sm text-muted-foreground">
            O mês ainda não terminou: o espelho pode ser enviado a partir de{' '}
            {sendableFrom}.
          </p>
        )}
        {canEdit && ended && sendable.length > 0 && (
          <SendForm
            key={month}
            month={month}
            users={sendable}
            fallbackFocusId={TABLE_TITLE_ID}
          />
        )}
        {rows.length > 0 && (
          <section className="@container flex flex-col gap-2">
            <h2
              id={TABLE_TITLE_ID}
              tabIndex={-1}
              className="text-base font-medium outline-none"
            >
              Funcionários do mês
            </h2>
            <Table stacked="narrow" aria-labelledby={TABLE_TITLE_ID}>
              <TableHeader>
                <TableRow>
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Enviado</TableHead>
                  <TableHead>Última resposta</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ user, hasAccount, status, sent, answer }) => (
                  <TableRow key={user.id}>
                    <TableHead scope="row" className="font-normal">
                      {user.name}
                      {!hasAccount && (
                        <span className="block text-muted-foreground">
                          Sem acesso ao Meu Ponto
                        </span>
                      )}
                    </TableHead>
                    <TableCell label="Situação">
                      <TimeSheetSignatureStatusBadge status={status} />
                    </TableCell>
                    <TableCell label="Enviado">{sent}</TableCell>
                    <TableCell
                      label="Última resposta"
                      className="whitespace-normal"
                    >
                      {answer ? (
                        <>
                          {answer.agreed ? 'Concordou' : 'Discordou'} em{' '}
                          {answer.at}
                          {answer.comment && (
                            <span className="block text-muted-foreground">
                              Comentário: {answer.comment}
                            </span>
                          )}
                        </>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        )}
        {ended && rows.length === 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            Ninguém tem batidas ou dias de trabalho nesse mês.
          </p>
        )}
      </_MainContent>
    </>
  )
}
