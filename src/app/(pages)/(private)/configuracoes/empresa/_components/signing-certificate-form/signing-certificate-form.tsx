'use client'

import { cn } from 'cn'
import { FileKey } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { FormField } from '@/app/components/ui/custom/form'
import { GuideLink } from '@/app/components/ui/custom/guide-link'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  SettingsRow,
  SettingsSection
} from '@/app/components/ui/custom/settings'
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
import { formatDocument } from '@/app/utils/document'
import { toWallClock } from '@/infra/dayjs'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'

import { removeSigningCertificate, saveSigningCertificate } from './actions'
import type {
  TRemoveSigningCertificateState,
  TSigningCertificateFormState
} from './types'

const formatDate = (date: Date): string =>
  toWallClock(date).format('DD/MM/YYYY')

const RemoveButton = () => {
  const initialState: TRemoveSigningCertificateState = {}
  const [, formAction, pending] = useActionState(
    async (): Promise<TRemoveSigningCertificateState> => {
      const result = await removeSigningCertificate()
      if (result.success) toast.success('Certificado removido!')
      else showActionError(result)
      return result
    },
    initialState
  )

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" />}>
        Remover certificado
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remover o certificado?</AlertDialogTitle>
          <AlertDialogDescription>
            Sem o certificado, o AEJ não pode ser gerado até outro ser enviado.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={formAction}>
            <Button
              type="submit"
              variant="destructive"
              disabled={pending}
              focusableWhenDisabled
              className="w-full"
            >
              <PendingContent pending={pending}>Remover</PendingContent>
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export const SigningCertificateForm = ({
  certificate
}: {
  certificate: TSigningCertificateSummary | null
}) => {
  const initialState: TSigningCertificateFormState = {}
  const [state, formAction, pending] = useActionState(
    saveSigningCertificate,
    initialState
  )
  const id = useId()
  const formReference = useRef<HTMLFormElement>(null)
  const inputReference = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const fileErrorId = `${id}-file-error`
  const fileNameId = `${id}-file-name`
  const fileButtonId = `${id}-file-button`
  const email = state.values?.email ?? certificate?.email
  const hadCertificate = useRef(!!certificate)

  // Removing the certificate unmounts its button and the open dialog, so the focus goes to the file picker
  useEffect(() => {
    if (!certificate && hadCertificate.current) {
      document
        .querySelector<HTMLElement>(`#${CSS.escape(fileButtonId)}`)
        ?.focus()
    }
    hadCertificate.current = !!certificate
  }, [certificate, fileButtonId])

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Certificado salvo com sucesso!')
      return
    }
    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }
    showActionError(state)
  }, [pending, state])

  return (
    <SettingsSection
      title="Certificado digital"
      description={
        <>
          O certificado A1 (e-CPF ou e-CNPJ da ICP-Brasil) que assina o AEJ,
          como pede a Portaria 671. Saiba mais no{' '}
          <GuideLink guide="timeSheet">
            guia do Espelho de Ponto e do AEJ
          </GuideLink>
          .
        </>
      }
      footer={
        <>
          {certificate && <RemoveButton />}
          <Button
            type="submit"
            form={`${id}-form`}
            disabled={pending}
            focusableWhenDisabled
          >
            <PendingContent pending={pending}>
              Salvar certificado
            </PendingContent>
          </Button>
        </>
      }
    >
      {certificate && (
        <SettingsRow label="Certificado atual">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Titular</dt>
            <dd>{certificate.holderName}</dd>
            <dt className="text-muted-foreground">Documento</dt>
            <dd className="font-mono tabular-nums">
              {formatDocument(certificate.holderDocument)}
            </dd>
            <dt className="text-muted-foreground">Validade</dt>
            <dd>
              {`${formatDate(certificate.validFrom)} a ${formatDate(certificate.validUntil)}`}
            </dd>
          </dl>
        </SettingsRow>
      )}
      <form
        key={certificate?.updatedAt.toISOString()}
        ref={formReference}
        id={`${id}-form`}
        action={(formData) => {
          // React resets the form after the action, so the chosen file is picked again on an error
          setFileName(null)
          formAction(formData)
        }}
        noValidate
      >
        <div role="group" aria-labelledby={`${id}-file-label`}>
          <SettingsRow
            label={
              <p
                id={`${id}-file-label`}
                className={cn(
                  'text-sm leading-none font-medium',
                  state.errors?.file && 'text-destructive'
                )}
              >
                {certificate
                  ? 'Novo certificado (.pfx ou .p12)'
                  : 'Certificado (.pfx ou .p12)'}
              </p>
            }
            error={state.errors?.file}
            errorId={fileErrorId}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button
                id={fileButtonId}
                type="button"
                variant="outline"
                aria-invalid={!!state.errors?.file}
                aria-describedby={cn(
                  fileNameId,
                  state.errors?.file && fileErrorId
                )}
                onClick={() => inputReference.current?.click()}
              >
                <FileKey aria-hidden="true" />
                Escolher arquivo
              </Button>
              <span id={fileNameId} className="text-sm text-muted-foreground">
                {fileName === null ? 'Nenhum arquivo escolhido' : fileName}
              </span>
            </div>
            <FieldInput
              ref={inputReference}
              type="file"
              name="file"
              accept=".pfx,.p12"
              className="hidden"
              tabIndex={-1}
              onChange={(event) =>
                setFileName(event.target.files?.[0]?.name ?? null)
              }
            />
          </SettingsRow>
        </div>
        {/* The browser fills a password and an email it finds on the page, so they only show when they are needed
            (#361) */}
        {(fileName !== null || !!state.errors) && (
          <FormField
            layout="row"
            id={`${id}-password`}
            name="password"
            type="password"
            label="Senha do certificado"
            autoComplete="new-password"
            error={state.errors?.password}
          />
        )}
        {(!!certificate || fileName !== null || !!state.errors) && (
          <FormField
            layout="row"
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="off"
            label="E-mail do responsável pelo programa"
            description="O AEJ informa esse e-mail junto do titular do certificado."
            defaultValue={email}
            error={state.errors?.email}
          />
        )}
      </form>
    </SettingsSection>
  )
}
