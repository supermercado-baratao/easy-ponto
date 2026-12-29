'use client'

import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/app/components/ui/shadcn/alert-dialog'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import type { TActionState } from '@/entry/action'
import type { TDeviceSummary } from '@/models/device/types'

import { confirmDeviceSwap, rejectDeviceSwap } from './actions'
import { DEVICES_TABLE_ID } from './utils'

const AnswerButton = ({
  label,
  title,
  description,
  answer,
  successMessage,
  variant,
  disabled,
  onPendingChange
}: {
  label: string
  title: string
  description: ReactNode
  answer: () => Promise<TActionState<null>>
  successMessage: string
  variant?: 'outline'
  disabled: boolean
  onPendingChange: (pending: boolean) => void
}) => {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  const submit = (): void => {
    onPendingChange(true)
    startTransition(async () => {
      const result = await answer()
      onPendingChange(false)
      if (!result.success) {
        showActionError(result)
        return
      }
      setOpen(false)
      toast.success(successMessage)
      document.querySelector<HTMLElement>(`#${DEVICES_TABLE_ID}`)?.focus()
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(isOpen) => !pending && setOpen(isOpen)}
    >
      <AlertDialogTrigger
        render={
          <Button
            size="sm"
            variant={variant}
            disabled={disabled}
            focusableWhenDisabled
          />
        }
      >
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <Button
            type="button"
            disabled={pending}
            focusableWhenDisabled
            onClick={submit}
          >
            <PendingContent pending={pending}>{label}</PendingContent>
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export const DeviceSwapAlert = ({
  device,
  usersWithoutCpf
}: {
  device: TDeviceSummary
  usersWithoutCpf: string[]
}) => {
  const [pending, setPending] = useState(false)
  const { id, name, serialNumber: currentSerialNumber } = device
  const serialNumber = (
    <span className="font-mono">{device.pendingSerialNumber}</span>
  )

  return (
    <Alert variant="warning" role="status">
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>
        O agente encontrou outro relógio no endereço de {name}
      </AlertTitle>
      <AlertDescription>
        <p>
          O relógio que respondeu tem o número de fabricação {serialNumber}
          {currentSerialNumber ? (
            <>
              , e o cadastrado é o{' '}
              <span className="font-mono">{currentSerialNumber}</span>.
            </>
          ) : (
            ', que a empresa já usou.'
          )}{' '}
          Se o relógio foi trocado, confirme a troca. Se não, confira o endereço
          IP do relógio e recuse. As sincronizações deste relógio ficam
          recusadas até você confirmar ou recusar a troca.
        </p>
        {usersWithoutCpf.length > 0 && (
          <>
            <p>
              Os relógios da Portaria 671 identificam os funcionários pelo CPF.
              Se for o caso do relógio novo, preencha antes, em{' '}
              <Link href="/funcionarios">Funcionários</Link>, o CPF que falta:
            </p>
            <ul className="list-disc pl-5">
              {usersWithoutCpf.map((name, index) => (
                <li key={`${name}|${index}`}>{name}</li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <AnswerButton
            label="Confirmar a troca"
            title="Confirmar a troca do relógio?"
            description={
              <>
                O relógio {serialNumber} passa a ser {name}, e o anterior fica
                desativado. Um relógio novo é lido a partir da data de início, e
                um que a empresa já usou continua do último registro recebido
                (NSR). As batidas do relógio anterior continuam salvas, e o AFD
                dele ainda pode ser importado.
              </>
            }
            answer={() => confirmDeviceSwap(id)}
            successMessage="Troca do relógio confirmada!"
            disabled={pending}
            onPendingChange={setPending}
          />
          <AnswerButton
            label="Recusar"
            title="Recusar a troca do relógio?"
            description={
              <>
                O relógio {name} continua o mesmo. Recuse depois de corrigir o
                endereço IP dele: se o agente ainda encontrar o relógio{' '}
                {serialNumber}, a próxima sincronização pede a confirmação de
                novo.
              </>
            }
            answer={() => rejectDeviceSwap(id)}
            successMessage="Troca do relógio recusada!"
            variant="outline"
            disabled={pending}
            onPendingChange={setPending}
          />
        </div>
      </AlertDescription>
    </Alert>
  )
}
