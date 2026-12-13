import { TimeSheetSignatureStatusBadge } from '@/app/components/blocks/time-sheet-signature-status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'

import { TimeSheetButton } from '../time-sheet-button/time-sheet-button'
import { AgreeButton } from './agree-button'
import { DisagreeDialog } from './disagree-dialog'
import type { TMySignature } from './types'
import { MY_SIGNATURES_TITLE_ID } from './utils'

export const MySignatures = ({
  signatures
}: {
  signatures: TMySignature[]
}) => (
  <section
    aria-labelledby={MY_SIGNATURES_TITLE_ID}
    className="flex flex-col gap-3"
  >
    <h3
      id={MY_SIGNATURES_TITLE_ID}
      tabIndex={-1}
      className="text-base font-medium outline-none"
    >
      Assinatura do espelho de ponto
    </h3>
    <p className="text-sm text-muted-foreground">
      Confira o espelho de cada mês enviado pelo RH e diga se concorda com ele.
      A resposta guarda o momento, o endereço IP e o navegador de onde você
      respondeu, e vale como a sua assinatura.
    </p>
    <Table aria-labelledby={MY_SIGNATURES_TITLE_ID}>
      <TableHeader>
        <TableRow>
          <TableHead>Mês</TableHead>
          <TableHead>Situação</TableHead>
          <TableHead>
            <span className="sr-only">Ações</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {signatures.map(({ month, label, status, hash, answer }) => (
          <TableRow key={month}>
            <TableHead scope="row" className="font-normal">
              {label}
            </TableHead>
            <TableCell className="whitespace-normal">
              <TimeSheetSignatureStatusBadge status={status} />
              {answer && (
                <span className="mt-1 block text-muted-foreground">
                  {answer.agreed ? 'Concordou' : 'Discordou'} em {answer.at}
                  {answer.comment && (
                    <span className="block">Comentário: {answer.comment}</span>
                  )}
                </span>
              )}
              {status === 'outdated' && (
                <span className="mt-1 block text-muted-foreground">
                  O espelho mudou depois da sua resposta. Confira de novo.
                </span>
              )}
            </TableCell>
            <TableCell>
              <div className="flex flex-wrap justify-end gap-2">
                <TimeSheetButton
                  month={month}
                  label="Baixar"
                  size="sm"
                  accessibleLabel={`Baixar o espelho de ${label}`}
                />
                {hash && (
                  <>
                    <AgreeButton month={month} label={label} hash={hash} />
                    <DisagreeDialog month={month} label={label} hash={hash} />
                  </>
                )}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </section>
)
