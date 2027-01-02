'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { showActionError } from '@/app/utils/action-error'
import {
  getHolidayErrorKey,
  hasPunchReasonError,
  hasScheduleError,
  LEFT_OUT_FIELD,
  MOTIVE_RESOLUTIONS_FIELD,
  PUNCH_REASONS_FIELD,
  RESOLUTIONS_FIELD,
  REVIEW_TOKEN_FIELD,
  SCHEDULE_CHOICES_FIELD
} from '@/entry/import-resolutions'
import type {
  PunchReason,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import type {
  TFileReview,
  TUnresolvedImport
} from '@/models/synchronization/types'

import { importFile, reviewFile } from './actions'
import { DoneStep, type TImportSummary, toImportSummary } from './done-step'
import { FileStep } from './file-step'
import {
  EMPTY_PICKS,
  isSameChoices,
  listCheckItems,
  toPunchChoices,
  type TPunchPicks
} from './punch-choices'
import { PunchesStep } from './punches-step'
import { RegistrationsStep } from './registrations-step'
import { ReviewStep } from './review-step'
import { SchedulesStep } from './schedules-step'
import { StepsNav, type TImportStep } from './steps-nav'
import type {
  TImportErrors,
  TImportResolutions,
  TPunchChoices,
  TScheduleChoices
} from './types'

type TFileRequest = TImportResolutions & {
  file: File
  format: string
  scheduleChoices: TScheduleChoices
}

type TRequest = TFileRequest & TPunchChoices

const toFormData = ({
  file,
  format,
  resolutions,
  motiveResolutions,
  scheduleChoices,
  punchReasons,
  leftOut
}: TRequest): FormData => {
  const formData = new FormData()
  formData.set('file', file)
  formData.set('format', format)
  formData.set(RESOLUTIONS_FIELD, JSON.stringify(resolutions))
  formData.set(MOTIVE_RESOLUTIONS_FIELD, JSON.stringify(motiveResolutions))
  formData.set(SCHEDULE_CHOICES_FIELD, JSON.stringify(scheduleChoices))
  formData.set(PUNCH_REASONS_FIELD, JSON.stringify(punchReasons))
  formData.set(LEFT_OUT_FIELD, JSON.stringify(leftOut))
  return formData
}

// The file goes again in each step, so the server keeps nothing of it before the confirmation (#342)
export const ReportImport = ({
  shiftPatterns,
  punchReasons
}: {
  shiftPatterns: TShiftPatternWithVersions[]
  punchReasons: Pick<PunchReason, 'id' | 'name'>[]
}) => {
  const [step, setStep] = useState<TImportStep>('file')
  const [hasMoved, setHasMoved] = useState(false)
  // Mounts the steps again for another file, so they never keep the choices of the previous one
  const [fileKey, setFileKey] = useState(0)
  const [registrationsKey, setRegistrationsKey] = useState(0)
  const [request, setRequest] = useState<TRequest | null>(null)
  const [result, setResult] = useState<TFileReview | null>(null)
  // What was missing at first: the choices already made stay on the step after the server resolves them
  const [unresolved, setUnresolved] = useState<TUnresolvedImport | null>(null)
  // Kept here, since the step is gone while a registration is missing and comes back after it
  const [punchPicks, setPunchPicks] = useState<TPunchPicks>(EMPTY_PICKS)
  // The items the editor already had on the screen, so a new one never reaches the review unseen
  const [seenItems, setSeenItems] = useState<string[]>([])
  const [errors, setErrors] = useState<TImportErrors>({})
  // Mounts the review again, so the focus goes to its title even when it replaces another one
  const [reviewKey, setReviewKey] = useState(0)
  const [isOutdated, setIsOutdated] = useState(false)
  const [done, setDone] = useState<TImportSummary | null>(null)
  const [pending, startTransition] = useTransition()

  const containerReference = useRef<HTMLDivElement>(null)

  // The server refuses the choices, so the first invalid one takes the focus once it is on the screen
  useEffect(() => {
    if (Object.keys(errors).length === 0) return
    containerReference.current
      ?.querySelector<HTMLElement>(
        ':scope > section:not([hidden]) :is([aria-invalid="true"], [data-invalid="true"])'
      )
      ?.focus()
  }, [errors])

  if (done) {
    return <DoneStep summary={done} onRestart={() => setDone(null)} />
  }

  const goTo = (next: TImportStep): void => {
    setHasMoved(true)
    setErrors({})
    setStep(next)
  }

  // The punch choices go only for what the last check lists. When the new one lists something else, the file is
  // reviewed again with the choices that still have an item
  const review = (
    next: TFileRequest,
    onReviewed: (data: TFileReview) => void,
    picks = punchPicks,
    check = result?.check ?? null
  ): void =>
    startTransition(async () => {
      let choices = toPunchChoices(check, picks)
      let state = await reviewFile(toFormData({ ...next, ...choices }))
      let { data } = state
      if (data?.review) {
        const fitted = toPunchChoices(data.check, picks)
        if (!isSameChoices(choices, fitted)) {
          choices = fitted
          state = await reviewFile(toFormData({ ...next, ...choices }))
          data = state.data ?? data
        }
      }
      startTransition(() => {
        if (data) {
          setRequest({ ...next, ...choices })
          setResult(data)
        }
        const nextErrors = state.errors ?? {}
        // Every choice goes in every request, so another step may bring its errors
        if (hasScheduleError(nextErrors)) goTo('schedules')
        else if (hasPunchReasonError(nextErrors)) goTo('punches')
        setErrors(nextErrors)
        if (!state.data) {
          showActionError(state)
          return
        }
        onReviewed(state.data)
      })
    })

  const askRegistrations = (missing: TUnresolvedImport): void => {
    setUnresolved(missing)
    setRegistrationsKey((key) => key + 1)
    goTo('registrations')
  }

  const readFile = (file: File, format: string): void =>
    review(
      {
        file,
        format,
        resolutions: {},
        motiveResolutions: {},
        scheduleChoices: {}
      },
      (data) => {
        setFileKey((key) => key + 1)
        setUnresolved(data.unresolved)
        setIsOutdated(false)
        setPunchPicks(EMPTY_PICKS)
        setSeenItems([])
      },
      EMPTY_PICKS,
      null
    )

  const submitRegistrations = ({
    resolutions,
    motiveResolutions
  }: TImportResolutions): void => {
    if (!request) return
    const next = {
      ...request,
      resolutions: { ...request.resolutions, ...resolutions },
      motiveResolutions: {
        inclusion: {
          ...request.motiveResolutions.inclusion,
          ...motiveResolutions.inclusion
        },
        disregard: {
          ...request.motiveResolutions.disregard,
          ...motiveResolutions.disregard
        }
      }
    }
    review(next, ({ unresolved: missing }) => {
      if (!missing) {
        goTo('schedules')
        return
      }
      const { unknownCodes, unknownMotives, unknownHolidays } = missing
      const isListed = unknownHolidays.every((date) =>
        unresolved?.unknownHolidays.includes(date)
      )
      if (!isListed || unknownCodes.length + unknownMotives.length > 0) {
        askRegistrations(missing)
        return
      }
      setErrors(
        Object.fromEntries(
          unknownHolidays.map((date) => [
            getHolidayErrorKey(date),
            'Cadastre o feriado para continuar'
          ])
        )
      )
    })
  }

  // The punches come before the review when there is something to check the editor hasn't seen
  const showReview = (next: TFileRequest, seen: string[]): void =>
    review(next, (data) => {
      setIsOutdated(false)
      setReviewKey((key) => key + 1)
      // Something registered in the first steps may have been removed since then
      if (data.unresolved) {
        askRegistrations(data.unresolved)
        return
      }
      const isSeen = listCheckItems(data.check).every((item) =>
        seen.includes(item)
      )
      if (!isSeen && step !== 'schedules') {
        toast.info('Os dados mudaram. Há novos itens a conferir.')
      }
      goTo(isSeen ? 'review' : 'punches')
    })

  const submitPunches = (): void => {
    if (!request) return
    const seen = listCheckItems(result?.check ?? null)
    setSeenItems(seen)
    showReview(request, seen)
  }

  const confirm = (): void => {
    if (!request || !result?.review) return
    const { review } = result
    const formData = toFormData(request)
    formData.set(REVIEW_TOKEN_FIELD, review.token)
    startTransition(async () => {
      const state = await importFile(formData)
      startTransition(() => {
        if (state.isOutdated) {
          setIsOutdated(true)
          return
        }
        if (!state.success) {
          showActionError(state)
          return
        }
        setDone(toImportSummary(result, review, request.scheduleChoices))
        setRequest(null)
        setResult(null)
        setUnresolved(null)
        goTo('file')
      })
    })
  }

  const isActive = (
    key: TImportStep
  ): { active: boolean; focusOnActive: boolean } => ({
    active: step === key,
    focusOnActive: hasMoved
  })

  return (
    <div ref={containerReference} className="flex flex-col gap-8">
      {step === 'file' && (
        <p className="text-sm text-muted-foreground">
          Traz do sistema anterior o que o relógio não guarda: as escalas, as
          batidas tratadas à mão e as justificativas. Os saldos são calculados
          pelo Easy Ponto, nunca importados.
        </p>
      )}
      <StepsNav
        current={step}
        skipped={[
          ...(unresolved ? [] : (['registrations'] as const)),
          ...(result?.check ? [] : (['punches'] as const))
        ]}
        disabled={pending}
        onSelect={goTo}
      />
      <FileStep
        {...isActive('file')}
        fileName={request?.file.name ?? null}
        result={result}
        pending={pending}
        onFile={readFile}
        onContinue={() => goTo(unresolved ? 'registrations' : 'schedules')}
      />
      {unresolved && (
        <RegistrationsStep
          key={`${fileKey}-${registrationsKey}`}
          {...isActive('registrations')}
          unresolved={unresolved}
          errors={errors}
          pending={pending}
          onSubmit={submitRegistrations}
          onBack={() => goTo('file')}
        />
      )}
      {result && request && (
        <SchedulesStep
          key={fileKey}
          {...isActive('schedules')}
          groups={result.scheduleGroups}
          periodStart={result.period.startDate}
          shiftPatterns={shiftPatterns}
          errors={errors}
          pending={pending}
          onSubmit={(scheduleChoices) =>
            showReview({ ...request, scheduleChoices }, [])
          }
          onBack={() => goTo(unresolved ? 'registrations' : 'file')}
        />
      )}
      {result?.check && request && (
        <PunchesStep
          key={`punches-${fileKey}`}
          {...isActive('punches')}
          check={result.check}
          reasons={punchReasons}
          picks={punchPicks}
          onPicksChange={setPunchPicks}
          errors={errors}
          pending={pending}
          onSubmit={submitPunches}
          onBack={() => goTo('schedules')}
        />
      )}
      {result?.review && request && (
        <ReviewStep
          key={`review-${reviewKey}`}
          {...isActive('review')}
          review={result.review}
          oddDays={result.oddDays}
          ignoredEmployees={result.ignoredEmployees}
          isOutdated={isOutdated}
          pending={pending}
          onImport={confirm}
          onReview={() => showReview(request, seenItems)}
          onBack={() => goTo(result.check ? 'punches' : 'schedules')}
        />
      )}
    </div>
  )
}
