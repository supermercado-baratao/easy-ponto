'use client'

import Link from 'next/link'

import { Button, buttonVariants } from '@/app/components/ui/shadcn/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/app/components/ui/shadcn/dialog'
import { formatRestSwapDate } from '@/app/utils/rest-swap'
import type { TRestSwapAdjustment } from '@/models/employee-request/types'

export const RestSwapDialog = ({
  open,
  onOpenChange,
  userId,
  userName,
  restSwap,
  finalFocus
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  userName: string
  restSwap: TRestSwapAdjustment
  finalFocus: () => HTMLElement | null
}) => {
  const [workDate, restDate] =
    restSwap.kind === 'work'
      ? [restSwap.date, restSwap.linkedDate]
      : [restSwap.linkedDate, restSwap.date]
  const calendarPath = `/calendario?${new URLSearchParams({
    funcionario: userId,
    mes: [workDate, restDate]
      .toSorted((a, b) => a.localeCompare(b))[0]
      .slice(0, 7)
  }).toString()}`

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>Troca de folga solicitada</DialogTitle>
          <DialogDescription>
            {`${userName} pediu a troca em Meu Ponto, e ela foi aprovada. Para desfazer, remova o ajuste de um dos dois dias no calendário.`}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Trabalha em</dt>
          <dd>{formatRestSwapDate(workDate)}</dd>
          <dt className="text-muted-foreground">Folga em</dt>
          <dd>{formatRestSwapDate(restDate)}</dd>
          <dt className="text-muted-foreground">Justificativa</dt>
          <dd className="whitespace-pre-wrap">{restSwap.note ?? '—'}</dd>
        </dl>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Fechar
          </DialogClose>
          <Link href={calendarPath} className={buttonVariants()}>
            Abrir no calendário
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
