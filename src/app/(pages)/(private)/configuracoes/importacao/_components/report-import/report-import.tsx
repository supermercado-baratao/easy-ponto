'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { showActionError } from '@/app/utils/action-error'
import {
  getHolidayErrorKey,
  hasScheduleError,
  MOTIVE_RESOLUTIONS_FIELD,
  RESOLUTIONS_FIELD,
  REVIEW_TOKEN_FIELD,
  SCHEDULE_CHOICES_FIELD
} from '@/entry/import-resolutions'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import type {
  TFileReview,
  TUnresolvedImport
} from '@/models/synchronization/types'

import { importFile, reviewFile } from './actions'
import { FileStep } from './file-step'
import { RegistrationsStep } from './registrations-step'
import { ReviewStep } from './review-step'
import { SchedulesStep } from './schedules-step'
import { StepsNav, type TImportStep } from './steps-nav'
import type {
  TImportErrors,
  TImportResolutions,
  TScheduleChoices
} from './types'

type TRequest = TImportResolutions & {
  file: File
  format: string
  scheduleChoices: TScheduleChoices
}

const toFormData = ({
  file,
  format,
  resolutions,
  motiveResolutions,
  scheduleChoices
}: TRequest): FormData => {
  const formData = new FormData()
  formData.set('file', file)
  formData.set('format', format)
  formData.set(RESOLUTIONS_FIELD, JSON.stringify(resolutions))
  formData.set(MOTIVE_RESOLUTIONS_FIELD, JSON.stringify(motiveResolutions))
  formData.set(SCHEDULE_CHOICES_FIELD, JSON.stringify(scheduleChoices))
  return formData
}

// The file goes again in each step, so the server keeps nothing of it before the confirmation (#342)
export const ReportImport = ({
  shiftPatterns
}: {
  shiftPatterns: TShiftPatternWithVersions[]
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
  const [errors, setErrors] = useState<TImportErrors>({})
  // Mounts the review again, so the focus goes to its title even when it replaces another one
  const [reviewKey, setReviewKey] = useState(0)
  const [isOutdated, setIsOutdated] = useState(false)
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

  const goTo = (next: TImportStep): void => {
    setHasMoved(true)
    setErrors({})
    setStep(next)
  }

  const review = (
    next: TRequest,
    onReviewed: (data: TFileReview) => void
  ): void =>
    startTransition(async () => {
      const state = await reviewFile(toFormData(next))
      startTransition(() => {
        const nextErrors = state.errors ?? {}
        // The choices of the schedules go in every request, so another step may bring their errors
        if (hasScheduleError(nextErrors)) goTo('schedules')
        setErrors(nextErrors)
        if (!state.data) {
          showActionError(state)
          return
        }
        setRequest(next)
        setResult(state.data)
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
      }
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

  const showReview = (next: TRequest): void =>
    review(next, (data) => {
      setIsOutdated(false)
      setReviewKey((key) => key + 1)
      // Something registered in the first steps may have been removed since then
      if (data.unresolved) askRegistrations(data.unresolved)
      else goTo('review')
    })

  const confirm = (): void => {
    if (!request || !result?.review) return
    const formData = toFormData(request)
    formData.set(REVIEW_TOKEN_FIELD, result.review.token)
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
        toast.success('Relatório importado com sucesso!')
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
      <StepsNav
        current={step}
        skipped={unresolved ? [] : ['registrations']}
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
            showReview({ ...request, scheduleChoices })
          }
          onBack={() => goTo(unresolved ? 'registrations' : 'file')}
        />
      )}
      {result?.review && request && (
        <ReviewStep
          key={`review-${reviewKey}`}
          {...isActive('review')}
          review={result.review}
          ignoredEmployees={result.ignoredEmployees}
          isOutdated={isOutdated}
          pending={pending}
          onImport={confirm}
          onReview={() => showReview(request)}
          onBack={() => goTo('schedules')}
        />
      )}
    </div>
  )
}
