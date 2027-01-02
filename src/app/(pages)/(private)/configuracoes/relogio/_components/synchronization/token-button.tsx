'use client'

import { Check, Copy } from 'lucide-react'
import { useId, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { GuideLink } from '@/app/components/ui/custom/guide-link'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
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
import { Label } from '@/app/components/ui/shadcn/label'
import { showActionError } from '@/app/utils/action-error'

import { generateToken } from './actions'

export const TokenButton = ({ hasToken }: { hasToken: boolean }) => {
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [isCopied, setIsCopied] = useState(false)
  const [pending, startTransition] = useTransition()
  const inputId = useId()

  const generate = (): void => {
    startTransition(async () => {
      const result = await generateToken()
      if (!result.success || !result.data) {
        showActionError(result)
        setOpen(false)
        return
      }
      setToken(result.data)
    })
  }

  const copy = async (): Promise<void> => {
    if (!token) return
    try {
      await navigator.clipboard.writeText(token)
      setIsCopied(true)
      toast.success('Token copiado!')
    } catch {
      toast.error('Não foi possível copiar o token.', {
        description: 'Selecione o token e copie-o pelo teclado.'
      })
    }
  }

  // The token is shown once, so it leaves the screen with the dialog. Until it arrives, the server may
  // already have replaced the previous one, so the dialog stays open to show the new one (the transition
  // is still pending while the page refreshes, after the token is shown)
  const changeOpen = (isOpen: boolean): void => {
    if (!isOpen && pending && !token) return
    setOpen(isOpen)
    if (isOpen) {
      return
    }

    setToken(null)
    setIsCopied(false)
  }

  const label = hasToken ? 'Gerar novo token' : 'Gerar token'

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        {token ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Token de sincronização</AlertDialogTitle>
              <AlertDialogDescription>
                Copie o token para a variável EASY_PONTO_TOKEN do arquivo .env
                do agente de sincronização e reinicie o agente. O token não será
                mostrado de novo. Para instalar e configurar o agente, veja o{' '}
                <GuideLink guide="agent">guia do agente</GuideLink>.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-3">
              <Label htmlFor={inputId}>Token</Label>
              <div className="flex gap-2">
                <FieldInput
                  id={inputId}
                  value={token}
                  readOnly
                  className="font-mono"
                  onFocus={(event) => event.currentTarget.select()}
                />
                <IconButton
                  tooltip={isCopied ? 'Token copiado' : 'Copiar o token'}
                  type="button"
                  variant="outline"
                  aria-label={isCopied ? 'Token copiado' : 'Copiar o token'}
                  onClick={() => void copy()}
                >
                  {isCopied ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Copy aria-hidden="true" />
                  )}
                </IconButton>
              </div>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Fechar</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {hasToken ? 'Gerar um novo token?' : 'Gerar o token?'}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {hasToken
                  ? 'O token atual deixa de valer na hora: o agente de sincronização só volta a sincronizar quando receber o novo.'
                  : 'O agente de sincronização, instalado na rede da loja, usa o token para enviar ao Easy Ponto os dados do relógio desta empresa.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
              <Button
                type="button"
                disabled={pending}
                focusableWhenDisabled
                onClick={generate}
              >
                <PendingContent pending={pending}>Gerar</PendingContent>
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}
