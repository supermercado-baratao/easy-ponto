'use client'

import { cn } from 'cn'
import { FileKey } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { GuideLink } from '@/app/components/ui/custom/guide-link'
import { Loader } from '@/app/components/ui/custom/loader'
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
import { Input } from '@/app/components/ui/shadcn/input'
import { showActionError } from '@/app/utils/action-error'
import { formatCnpj, formatCpf } from '@/app/utils/document'
import { CNPJ_LENGTH } from '@/constants/length'
import { toWallClock } from '@/infra/dayjs'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'

import { removeSigningCertificate, saveSigningCertificate } from './actions'
import type {
  TRemoveSigningCertificateState,
  TSigningCertificateFormState
} from './types'

const formatDocument = (document: string): string =>
  document.length === CNPJ_LENGTH ? formatCnpj(document) : formatCpf(document)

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
              {pending ? <Loader mode="inline" label="Remover" /> : 'Remover'}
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
            {pending ? (
              <Loader mode="inline" label="Salvar certificado" />
            ) : (
              'Salvar certificado'
            )}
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
            <Input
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
        <FormField
          layout="row"
          id={`${id}-password`}
          name="password"
          type="password"
          label="Senha do certificado"
          autoComplete="off"
          description={
            certificate ? 'Só é pedida com um novo certificado.' : undefined
          }
          error={state.errors?.password}
        />
        <FormField
          layout="row"
          id={`${id}-email`}
          name="email"
          type="email"
          label="E-mail do responsável pelo programa"
          description="O AEJ informa esse e-mail junto do titular do certificado."
          defaultValue={email}
          error={state.errors?.email}
        />
      </form>
    </SettingsSection>
  )
}
