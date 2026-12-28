'use client'

import { ExternalLink } from 'lucide-react'
import Link from 'next/link'
import { type FormEvent, type ReactNode, useId, useState } from 'react'

import { MissingRecord } from '@/app/components/blocks/missing-record'
import { Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import { Label } from '@/app/components/ui/shadcn/label'
import { getCreateHref } from '@/app/utils/create-link'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import { getPunchReasonErrorKey } from '@/entry/import-resolutions'
import type { PunchReason } from '@/infra/database/types'
import {
  CLOCK_FAILURE_REASON_NAMES,
  isSameReasonName
} from '@/models/punch-reason/utils'
import type { TPunchCheck } from '@/models/synchronization/types'

import { KEEP_REASON, type TPunchPicks } from './punch-choices'
import { StepSection } from './step-section'
import type { TImportErrors } from './types'
import {
  formatCount,
  formatDate,
  formatJustification,
  formatTime,
  formatTimes,
  getPunchDate
} from './utils'

type TReason = Pick<PunchReason, 'id' | 'name'>

// A longer list starts closed, so the sections after it stay within reach, and only mounts once opened
const MAX_OPEN_ITEMS = 10

const isClockFailure = ({ name }: { name: string }): boolean =>
  CLOCK_FAILURE_REASON_NAMES.some((failure) => isSameReasonName(failure, name))

const toReasonOptions = (
  reasons: TReason[]
): { value: string; label: string }[] => {
  const sorted = reasons.toSorted((a, b) => a.name.localeCompare(b.name))
  return [
    { value: KEEP_REASON, label: 'Manter o motivo original' },
    ...[
      ...sorted.filter((reason) => isClockFailure(reason)),
      ...sorted.filter((reason) => !isClockFailure(reason))
    ].map(({ id, name }) => ({ value: id, label: name }))
  ]
}

const formatReason = (reason: string | null): string =>
  reason === null ? 'sem motivo' : reason

const getLeaveOutLabel = (datetime: Date, name: string): string =>
  `Deixar de fora a batida de ${formatDate(getPunchDate(datetime))} às ${formatTime(datetime)} de ${name}`

const toggle = (items: string[], item: string, isIn: boolean): string[] =>
  isIn ? [...items, item] : items.filter((other) => other !== item)

const CheckOption = ({
  id,
  checked,
  onChange,
  children
}: {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) => (
  <div className="flex items-start gap-2">
    <Checkbox id={id} checked={checked} onCheckedChange={onChange} />
    <Label htmlFor={id} className="font-normal">
      {children}
    </Label>
  </div>
)

const CheckSection = ({
  title,
  description,
  details,
  count,
  children
}: {
  title: string
  description: string
  details: string
  count: number
  children: ReactNode
}) => {
  const titleId = useId()
  const [isOpen, setIsOpen] = useState(count <= MAX_OPEN_ITEMS)
  if (count === 0) return null
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 border-t pt-4 text-sm"
    >
      <h3 id={titleId} className="font-medium">
        {title}
      </h3>
      <p className="max-w-prose text-muted-foreground">{description}</p>
      <details
        open={isOpen}
        onToggle={(event) => setIsOpen(event.currentTarget.open)}
      >
        <summary className="cursor-pointer">{details}</summary>
        {isOpen && <ul className="mt-3 flex flex-col divide-y">{children}</ul>}
      </details>
    </section>
  )
}

const PunchRecordsLink = ({
  name,
  userId,
  date
}: {
  name: string
  userId: string
  date: string
}) => (
  <Link
    href={getPunchRecordsHref({ userId, initialDate: date, finalDate: date })}
    target="_blank"
    className="underline underline-offset-4"
  >
    Ver o dia
    <ExternalLink
      aria-hidden="true"
      className="ml-1 inline size-3.5 align-text-top"
    />
    <span className="sr-only">
      {' '}
      {formatDate(date)} de {name} (abre em outra aba)
    </span>
  </Link>
)

export const PunchesStep = ({
  active,
  focusOnActive,
  check,
  reasons,
  picks,
  onPicksChange,
  errors,
  pending,
  onSubmit,
  onBack
}: {
  active: boolean
  focusOnActive: boolean
  check: TPunchCheck
  reasons: TReason[]
  picks: TPunchPicks
  onPicksChange: (update: (current: TPunchPicks) => TPunchPicks) => void
  errors: TImportErrors
  pending: boolean
  onSubmit: () => void
  onBack: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const { gaps, nearby, oddDays, justifiedDays, corrections, missing } = check
  const reasonOptions = toReasonOptions(reasons)
  const { gapReasons, keptPunches, leftOut } = picks

  const getGapReason = (gapId: string): string =>
    gapReasons[gapId] ?? KEEP_REASON

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    onSubmit()
  }

  // The same punch may be in two lists, which then share its choice
  const renderLeaveOut = (
    list: string,
    itemId: string,
    label: ReactNode
  ): ReactNode => (
    <CheckOption
      id={`${id}-${list}-${itemId}`}
      checked={leftOut.includes(itemId)}
      onChange={(checked) =>
        onPicksChange((current) => ({
          ...current,
          leftOut: toggle(current.leftOut, itemId, checked)
        }))
      }
    >
      {label}
    </CheckOption>
  )

  return (
    <StepSection
      title="Batidas e justificativas a conferir"
      description="Veja o que chamou a atenção nas batidas e nas justificativas do período. Tudo aqui é opcional: a importação segue sem nenhuma escolha."
      active={active}
      focusOnActive={focusOnActive}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onBack}
          >
            Voltar
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={pending}
            focusableWhenDisabled
          >
            <PendingContent pending={pending}>Revisar</PendingContent>
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col gap-6"
      >
        {gaps.length > 0 && (
          <section
            aria-labelledby={`${id}-gaps`}
            className="flex flex-col gap-3 text-sm"
          >
            <h3 id={`${id}-gaps`} className="font-medium">
              Possíveis falhas do relógio
            </h3>
            <p className="max-w-prose text-muted-foreground">
              Nestes horários o relógio não registrou ninguém, e vários
              funcionários tiveram batidas incluídas. Se o relógio falhou,
              escolha o motivo certo. É só uma suspeita: confirme antes de
              trocar.
            </p>
            <MissingRecord
              message="Não encontrou o motivo?"
              linkLabel="Cadastrar motivo"
              href={getCreateHref('/motivos-de-batida')}
            />
            {gaps.map((gap, index) => {
              const gapId = `${id}-gap-${index}`
              const reasonId = getGapReason(gap.id)
              const users = new Set(gap.punches.map(({ userId }) => userId))
              const error = gap.punches
                .map((punch) => errors[getPunchReasonErrorKey(punch.id)])
                .find(Boolean)
              return (
                <section
                  key={gap.id}
                  aria-labelledby={`${gapId}-title`}
                  className="flex flex-col gap-4 rounded-lg border p-4"
                >
                  <h4 id={`${gapId}-title`} className="font-medium">
                    {formatDate(gap.date)}, das {formatTime(gap.start)} às{' '}
                    {formatTime(gap.end)}:{' '}
                    {formatCount(users.size, 'funcionário', 'funcionários')}
                  </h4>
                  <Select
                    id={`${gapId}-reason`}
                    label="Motivo das batidas"
                    placeholder="Selecione o motivo"
                    options={reasonOptions}
                    defaultValue={reasonId}
                    resetKey="reason"
                    error={error}
                    className="max-w-lg"
                    onValueChange={(value) =>
                      onPicksChange((current) => ({
                        ...current,
                        gapReasons: {
                          ...current.gapReasons,
                          [gap.id]: value ?? KEEP_REASON
                        }
                      }))
                    }
                  />
                  <details>
                    <summary className="cursor-pointer">
                      {reasonId === KEEP_REASON
                        ? 'Ver as batidas'
                        : 'Escolher quais batidas recebem o motivo'}
                    </summary>
                    <ul className="mt-3 flex flex-col gap-2">
                      {gap.punches.map((punch) => {
                        const text = `${punch.name}, ${formatTime(punch.datetime)}. ${punch.isSaved ? 'Já importada, motivo atual' : 'Motivo original'}: ${formatReason(punch.reason)}`
                        if (!punch.canChange) {
                          return (
                            <li key={punch.id}>
                              {text}. Tratada à mão, não muda.
                            </li>
                          )
                        }
                        return (
                          <li key={punch.id}>
                            {reasonId === KEEP_REASON ? (
                              text
                            ) : (
                              <CheckOption
                                id={`${gapId}-${punch.id}`}
                                checked={!keptPunches.includes(punch.id)}
                                onChange={(checked) =>
                                  onPicksChange((current) => ({
                                    ...current,
                                    keptPunches: toggle(
                                      current.keptPunches,
                                      punch.id,
                                      !checked
                                    )
                                  }))
                                }
                              >
                                {text}
                              </CheckOption>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </details>
                </section>
              )
            })}
          </section>
        )}
        <CheckSection
          title="Batidas próximas de outra"
          description="Estas batidas incluídas ficam a poucos minutos de outra do mesmo funcionário. Pode ser a mesma batida duas vezes."
          details={formatCount(nearby.length, 'batida', 'batidas')}
          count={nearby.length}
        >
          {nearby.map((punch) => (
            <li key={punch.id} className="flex flex-col gap-2 py-3">
              <span>
                {punch.name}, {formatDate(punch.date)}: incluída às{' '}
                {formatTime(punch.datetime)}, perto de{' '}
                {formatTimes(punch.others)}
              </span>
              {renderLeaveOut(
                'nearby',
                punch.id,
                getLeaveOutLabel(punch.datetime, punch.name)
              )}
            </li>
          ))}
        </CheckSection>
        <CheckSection
          title="Dias com um número ímpar de batidas"
          description="Depois da importação, falta uma batida ou sobra uma nestes dias. Você pode deixar de fora uma batida do relatório, ou completar o dia em Registros de ponto depois de importar."
          details={formatCount(oddDays.length, 'dia', 'dias')}
          count={oddDays.length}
        >
          {oddDays.map(({ userId, name, date, punches }) => (
            <li key={`${userId}-${date}`} className="flex flex-col gap-2 py-3">
              <span>
                {name}, {formatDate(date)}:{' '}
                {formatTimes(punches.map(({ datetime }) => datetime))}.{' '}
                <PunchRecordsLink name={name} userId={userId} date={date} />
              </span>
              {punches.map(
                (punch) =>
                  punch.id && (
                    <div key={punch.id}>
                      {renderLeaveOut(
                        'odd',
                        punch.id,
                        getLeaveOutLabel(punch.datetime, name)
                      )}
                    </div>
                  )
              )}
            </li>
          ))}
        </CheckSection>
        <CheckSection
          title="Justificativas de dia inteiro com batidas"
          description="O funcionário tem batidas em um dia que o relatório justifica por inteiro."
          details={formatCount(
            justifiedDays.length,
            'justificativa',
            'justificativas'
          )}
          count={justifiedDays.length}
        >
          {justifiedDays.map(({ id: itemId, justification, days }) => (
            <li key={itemId} className="flex flex-col gap-2 py-3">
              <span>
                {justification.name}: {formatJustification(justification)}
              </span>
              <ul className="text-muted-foreground">
                {days.map(({ date, times }) => (
                  <li key={date}>
                    Batidas em {formatDate(date)}: {formatTimes(times)}
                  </li>
                ))}
              </ul>
              {renderLeaveOut(
                'justification',
                itemId,
                `Deixar de fora a justificativa de ${justification.name}: ${formatJustification(justification)}`
              )}
            </li>
          ))}
        </CheckSection>
        <CheckSection
          title="Justificativas com o horário corrigido"
          description="Uma importação anterior salvou estas justificativas com o horário do relatório. Elas passam a ter o horário da escala do funcionário no dia."
          details={formatCount(
            corrections.length,
            'justificativa',
            'justificativas'
          )}
          count={corrections.length}
        >
          {corrections.map(({ id: itemId, justification }) => (
            <li key={itemId} className="flex flex-col gap-2 py-3">
              <span>
                {justification.name}: {formatJustification(justification)}
              </span>
              {renderLeaveOut(
                'correction',
                itemId,
                <>
                  Deixar de fora a correção
                  <span className="sr-only">
                    {' '}
                    de {justification.name}:{' '}
                    {formatJustification(justification)}
                  </span>
                </>
              )}
            </li>
          ))}
        </CheckSection>
        <CheckSection
          title="Batidas que o relatório não tem mais"
          description="Uma importação anterior incluiu estas batidas, e este relatório não as tem. Elas continuam salvas. Para remover uma, use Tratar batidas no dia dela."
          details={formatCount(missing.length, 'batida', 'batidas')}
          count={missing.length}
        >
          {missing.map(
            ({ id: itemId, name, userId, date, datetime, reason }) => (
              <li key={itemId} className="py-3">
                {name}, {formatDate(getPunchDate(datetime))} às{' '}
                {formatTime(datetime)}. Motivo: {formatReason(reason)}.{' '}
                <PunchRecordsLink name={name} userId={userId} date={date} />
              </li>
            )
          )}
        </CheckSection>
      </form>
    </StepSection>
  )
}
