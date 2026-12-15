'use client'

import {
  type ReactNode,
  startTransition,
  useActionState,
  useRef,
  useState
} from 'react'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Input } from '@/app/components/ui/shadcn/input'
import { showActionError } from '@/app/utils/action-error'
import type { TActionError } from '@/entry/action'
import {
  MOTIVE_RESOLUTIONS_FIELD,
  RESOLUTIONS_FIELD
} from '@/entry/import-resolutions'
import type { TUnresolvedImport } from '@/models/synchronization/types'
import { ReportFileTooLargeError } from '@/models/time-card-report/errors'
import { isReportFileTooLarge } from '@/models/time-card-report/utils'

import {
  ImportResolutionDialog,
  type TImportResolutions
} from './import-resolution-dialog'
import { ReportFormatSelect } from './report-format-select'

export type TReportImportState = TActionError & {
  success?: boolean
  unresolved?: Omit<TUnresolvedImport, 'status'>
  errors?: Record<string, string>
}

export const ReportImportForm = <TState extends TReportImportState>({
  action,
  onSuccess,
  descriptionId,
  children
}: {
  descriptionId?: string
  action: (state: TState, formData: FormData) => Promise<TState>
  onSuccess: (state: TState) => void
  children: ReactNode
}) => {
  const formReference = useRef<HTMLFormElement>(null)
  const inputReference = useRef<HTMLInputElement>(null)
  const fileReference = useRef<File | null>(null)
  const formatReference = useRef<FormDataEntryValue | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  // Remounts the dialog for each unresolved import, so it never keeps the choices of a cancelled one
  const [dialogKey, setDialogKey] = useState(0)
  const [state, formAction, pending] = useActionState<TState, FormData>(
    async (previousState, formData) => {
      const result = await action(previousState, formData)
      formReference.current?.reset()
      if (result.errors) return result
      if (result.unresolved) {
        setDialogKey((key) => key + 1)
        setIsDialogOpen(true)
        return result
      }
      if (result.success) {
        setIsDialogOpen(false)
        onSuccess(result)
      } else if (showActionError(result)) {
        setIsDialogOpen(false)
      }
      return result
    },
    {} as Awaited<TState>
  )

  const submitFile = (formData: FormData): void => {
    const file = formData.get('file') as File
    // Vercel refuses the request before the action runs, which the client would only see as a
    // failed request
    if (isReportFileTooLarge(file)) {
      const { message, action } = new ReportFileTooLargeError()
      showActionError({ message, action })
      formReference.current?.reset()
      return
    }
    fileReference.current = file
    formatReference.current = formData.get('format')
    formAction(formData)
  }

  const submitResolutions = ({
    resolutions,
    motiveResolutions
  }: TImportResolutions): void => {
    if (!fileReference.current || !formatReference.current) return
    const formData = new FormData()
    formData.set('file', fileReference.current)
    formData.set('format', formatReference.current)
    formData.set(RESOLUTIONS_FIELD, JSON.stringify(resolutions))
    formData.set(MOTIVE_RESOLUTIONS_FIELD, JSON.stringify(motiveResolutions))
    startTransition(() => formAction(formData))
  }

  return (
    <>
      <form
        action={submitFile}
        ref={formReference}
        className="flex flex-wrap items-center gap-2"
      >
        <ReportFormatSelect disabled={pending} />
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          focusableWhenDisabled
          aria-describedby={descriptionId}
          onClick={() => inputReference.current?.click()}
        >
          <PendingContent pending={pending && !isDialogOpen}>
            {children}
          </PendingContent>
        </Button>
        <Input
          ref={inputReference}
          type="file"
          name="file"
          accept=".xls,.xlsx,.csv"
          className="hidden"
          disabled={pending}
          onChange={() => formReference.current?.requestSubmit()}
        />
      </form>
      {state.unresolved && (
        <ImportResolutionDialog
          key={dialogKey}
          open={isDialogOpen}
          unresolved={state.unresolved}
          errors={state.errors}
          pending={pending}
          onSubmit={submitResolutions}
          onCancel={() => setIsDialogOpen(false)}
        />
      )}
    </>
  )
}
