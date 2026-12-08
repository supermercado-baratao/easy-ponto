'use client'

import { FileText, TriangleAlert } from 'lucide-react'
import { type FormEvent, useId, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { Loader } from '@/app/components/ui/custom/loader'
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
import { Input } from '@/app/components/ui/shadcn/input'
import { Label } from '@/app/components/ui/shadcn/label'
import {
  Progress,
  ProgressLabel,
  ProgressValue
} from '@/app/components/ui/shadcn/progress'
import { showActionError } from '@/app/utils/action-error'
import type { DeviceCredentials } from '@/infra/database/types'
import type { TDeviceModel } from '@/models/device/types'
import { DEVICE_MODEL_LABELS } from '@/models/device/utils'
import {
  findInvalidAfdLine,
  getAfdRecordLines
} from '@/models/synchronization/_utils/afd-file'
import { splitIntoBatches } from '@/models/synchronization/_utils/runner'
import {
  EmptyAfdFileError,
  InvalidAfdFileError
} from '@/models/synchronization/errors'

import {
  failAfdImport,
  findDeviceSerialNumber,
  finishAfdImport,
  sendAfdRecords,
  startAfdImport
} from './actions'

type TDevice = Pick<DeviceCredentials, 'model' | 'serialNumber'>

type TProgress = { sent: number; total: number }

const describeSavedRecords = (count: number): string => {
  if (count === 0) return 'Nenhuma batida nova: todas já estavam salvas.'
  return count === 1
    ? '1 batida nova foi salva.'
    : `${count} batidas novas foram salvas.`
}

const showError = ({ message, action }: Error & { action?: string }): void => {
  showActionError({ message, action })
}

// The file is read and checked in the browser, so a file that isn't an AFD sends nothing
const readRecordLines = async (file: File): Promise<string[] | null> => {
  const afd = await file.text()
  const invalidLine = findInvalidAfdLine(afd)
  if (invalidLine !== null) {
    showError(new InvalidAfdFileError(invalidLine))
    return null
  }
  const lines = getAfdRecordLines(afd)
  if (lines.length === 0) {
    showError(new EmptyAfdFileError())
    return null
  }
  return lines
}

const sendBatches = async (
  id: string,
  batches: string[][],
  onProgress: (progress: TProgress) => void
): Promise<boolean> => {
  for (const [index, batch] of batches.entries()) {
    const result = await sendAfdRecords(id, batch.join('\n'))
    if (!result.success) {
      // A known error already failed the import, and any other one leaves it running until it is failed
      if (result.fatalError) await failAfdImport(id)
      showActionError(result)
      return false
    }
    onProgress({ sent: index + 1, total: batches.length })
  }
  return true
}

const DeviceConfirmation = ({
  device,
  pending,
  progress,
  onImport
}: {
  device: TDevice & { serialNumber: string }
  pending: boolean
  progress: TProgress | null
  onImport: (file: File) => void
}) => {
  const inputReference = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [typed, setTyped] = useState('')
  const warningId = useId()
  const fileNameId = useId()
  const serialNumberId = useId()
  const canImport = !pending && !!file && typed.trim() === device.serialNumber

  // Like GitHub's confirmation, Enter imports once the typed number matches
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (canImport) onImport(file)
  }

  return (
    <form onSubmit={submit} className="contents">
      <AlertDialogHeader>
        <AlertDialogTitle>Importar o AFD</AlertDialogTitle>
        <AlertDialogDescription>
          Quando o agente de sincronização não alcança o relógio, importe o AFD
          exportado dele. As batidas e os registros (NSR) já salvos são
          ignorados, e os funcionários que só existem no arquivo entram como
          desligados.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div className="grid gap-4 text-sm">
        <Alert role={undefined} id={warningId}>
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>
            Este AFD é do relógio{' '}
            {DEVICE_MODEL_LABELS[device.model as TDeviceModel]}, número de série{' '}
            <span className="font-mono">{device.serialNumber}</span>?
          </AlertTitle>
          <AlertDescription>
            O registro (NSR) de onde a sincronização continua só vale dentro do
            mesmo relógio: o arquivo de outro relógio misturaria as batidas.
          </AlertDescription>
        </Alert>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            focusableWhenDisabled
            autoFocus
            aria-describedby={fileNameId}
            onClick={() => inputReference.current?.click()}
          >
            <FileText aria-hidden="true" />
            Escolher arquivo
          </Button>
          <span
            id={fileNameId}
            title={file?.name}
            className="truncate text-muted-foreground"
          >
            {file?.name ?? 'Nenhum arquivo escolhido'}
          </span>
          <Input
            ref={inputReference}
            type="file"
            accept=".txt"
            className="hidden"
            tabIndex={-1}
            disabled={pending}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={serialNumberId} className="block">
            Para confirmar, digite{' '}
            <span className="font-mono">{device.serialNumber}</span>
          </Label>
          <Input
            id={serialNumberId}
            value={typed}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="font-mono"
            disabled={pending}
            aria-describedby={warningId}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        {progress && (
          <Progress value={(progress.sent / progress.total) * 100}>
            <ProgressLabel>
              Enviando {progress.sent} de {progress.total} partes
            </ProgressLabel>
            <ProgressValue />
          </Progress>
        )}
      </div>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
        <Button type="submit" disabled={!canImport} focusableWhenDisabled>
          {pending ? <Loader mode="inline" label="Importar" /> : 'Importar'}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}

export const AfdImportButton = () => {
  const [open, setOpen] = useState(false)
  const [device, setDevice] = useState<TDevice | null>(null)
  const [progress, setProgress] = useState<TProgress | null>(null)
  const [loading, startLoading] = useTransition()
  const [pending, startImport] = useTransition()

  // A request answered after the dialog closed, or after it opened again, is left out
  const requestReference = useRef(0)

  const changeOpen = (isOpen: boolean): void => {
    if (!isOpen && pending) return
    requestReference.current++
    setOpen(isOpen)
    setProgress(null)
    setDevice(null)
    if (!isOpen) return
    const request = requestReference.current
    startLoading(async () => {
      const result = await findDeviceSerialNumber()
      if (request !== requestReference.current) return
      if (!result.success || !result.data) {
        showActionError(result)
        setOpen(false)
        return
      }
      setDevice(result.data)
    })
  }

  const serialNumber = device?.serialNumber ?? null

  const sendFile = async (
    confirmedSerialNumber: string,
    file: File
  ): Promise<number | null> => {
    const lines = await readRecordLines(file)
    if (!lines) return null
    const started = await startAfdImport(confirmedSerialNumber)
    if (!started.success || !started.data) {
      showActionError(started)
      return null
    }
    const { id } = started.data
    const batches = splitIntoBatches(lines)
    setProgress({ sent: 0, total: batches.length })
    try {
      if (!(await sendBatches(id, batches, setProgress))) return null
    } catch {
      await failAfdImport(id)
      showActionError({ fatalError: true })
      return null
    }
    const finished = await finishAfdImport(id)
    if (!finished.success || !finished.data) {
      showActionError(finished)
      return null
    }
    return finished.data.savedRecords
  }

  const importFile = (confirmedSerialNumber: string, file: File): void => {
    startImport(async () => {
      const savedRecords = await sendFile(confirmedSerialNumber, file)
      if (savedRecords === null) {
        setProgress(null)
        return
      }
      toast.success('AFD importado com sucesso!', {
        description: describeSavedRecords(savedRecords)
      })
      setOpen(false)
      setDevice(null)
    })
  }

  const renderContent = () => {
    if (loading || !device) {
      return (
        <>
          <AlertDialogHeader>
            <AlertDialogTitle>Importar o AFD</AlertDialogTitle>
            <AlertDialogDescription>
              Buscando o número de série do relógio da empresa.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Loader mode="inline" className="mx-auto" />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
          </AlertDialogFooter>
        </>
      )
    }
    if (!serialNumber) {
      return (
        <>
          <AlertDialogHeader>
            <AlertDialogTitle>Importar o AFD</AlertDialogTitle>
            <AlertDialogDescription>
              O número de série do relógio da empresa ainda não é conhecido, e
              só o AFD desse relógio pode ser importado. O agente de
              sincronização salva o número na primeira sincronização com o
              relógio: sincronize uma vez antes de importar o arquivo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Fechar</AlertDialogCancel>
          </AlertDialogFooter>
        </>
      )
    }
    return (
      <DeviceConfirmation
        device={{ ...device, serialNumber }}
        pending={pending}
        progress={progress}
        onImport={(file) => importFile(serialNumber, file)}
      />
    )
  }

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>
        Importar AFD
      </AlertDialogTrigger>
      <AlertDialogContent>{renderContent()}</AlertDialogContent>
    </AlertDialog>
  )
}
