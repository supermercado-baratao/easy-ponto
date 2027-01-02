'use client'

import { TriangleAlert } from 'lucide-react'
import { type FormEvent, type ReactNode, useId, useState } from 'react'
import { toast } from 'sonner'

import { Disclosure } from '@/app/components/ui/custom/disclosure'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Alert, AlertTitle } from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/app/components/ui/shadcn/collapsible'
import { getScheduleErrorKey } from '@/entry/import-resolutions'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import type {
  TScheduleGroup,
  TScheduleSuggestion,
  TScheduleUser
} from '@/models/synchronization/types'

import { LinkDetailsFields } from './link-details-fields'
import { ReplacedLinks } from './replaced-links'
import { SchedulePeriods } from './schedule-periods'
import { SchedulePicker } from './schedule-picker'
import {
  createPeriod,
  DEFAULT_DETAILS,
  fitDetails,
  getDefaultPick,
  getReplacedLinks,
  type TLinkDetails,
  toScheduleChoice,
  toSuggestedPeriod,
  type TPeriodPick,
  type TSchedulePick
} from './schedule-state'
import { ScheduleSuggestions } from './schedule-suggestions'
import { StepSection } from './step-section'
import type { TImportErrors, TScheduleChoices } from './types'
import { formatCount, formatDate } from './utils'

const describeReplaced = ({
  ended,
  changed,
  removed
}: Record<'ended' | 'changed' | 'removed', number>): string =>
  new Intl.ListFormat('pt-BR').format([
    ...(ended > 0
      ? [
          formatCount(
            ended,
            'vínculo será encerrado',
            'vínculos serão encerrados'
          )
        ]
      : []),
    ...(changed > 0
      ? [
          formatCount(
            changed,
            'vínculo será alterado',
            'vínculos serão alterados'
          )
        ]
      : []),
    ...(removed > 0
      ? [
          formatCount(
            removed,
            'vínculo será removido',
            'vínculos serão removidos'
          )
        ]
      : [])
  ])

const countUsers = (groups: TScheduleGroup[]): number =>
  groups.reduce((total, { users }) => total + users.length, 0)

// Most employees follow the schedule of the report, so only the ones without a schedule, or whose punches
// don't match it, ask for a look (#361)
const needsCheck = ({
  reportSchedule,
  currentPatterns,
  users
}: TScheduleGroup): boolean =>
  (reportSchedule === null && currentPatterns.length === 0) ||
  users.some(({ reportMismatch }) => reportMismatch !== null)

export const SchedulesStep = ({
  active,
  focusOnActive,
  groups,
  periodStart,
  shiftPatterns,
  errors,
  pending,
  onSubmit,
  onBack
}: {
  active: boolean
  focusOnActive: boolean
  groups: TScheduleGroup[]
  periodStart: string
  shiftPatterns: TShiftPatternWithVersions[]
  errors: TImportErrors
  pending: boolean
  onSubmit: (choices: TScheduleChoices) => void
  onBack: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const [groupPicks, setGroupPicks] = useState<Record<string, TSchedulePick>>(
    {}
  )
  const [userPicks, setUserPicks] = useState<
    Record<string, TSchedulePick | null>
  >({})
  // By employee and pattern, since the week, the day and the stage of a pattern mean nothing in another one
  const [details, setDetails] = useState<Record<string, TLinkDetails>>({})
  const [daysOff, setDaysOff] = useState<Record<string, string[]>>({})
  const [periods, setPeriods] = useState<Record<string, TPeriodPick[]>>({})
  const [discarded, setDiscarded] = useState<Record<string, string[]>>({})
  // The select keeps its own value, so using a suggestion mounts it again with the new one
  const [suggestionsUsed, setSuggestionsUsed] = useState<
    Record<string, number>
  >({})
  const [reportCount, setReportCount] = useState(0)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  const [shownErrors, setShownErrors] = useState(errors)

  const hasGroupErrors = ({ users }: TScheduleGroup): boolean =>
    Object.keys(errors).some((key) =>
      users.some((user) => key.startsWith(getScheduleErrorKey(user.id, '')))
    )

  // New errors open their groups once, before the focus goes to the first invalid field
  if (errors !== shownErrors) {
    setShownErrors(errors)
    setOpenGroups((current) => ({
      ...current,
      ...Object.fromEntries(
        groups
          .filter((group) => hasGroupErrors(group))
          .map(({ key }) => [key, true])
      )
    }))
  }

  const getGroupPick = (group: TScheduleGroup): TSchedulePick =>
    groupPicks[group.key] ?? getDefaultPick(group, periodStart)
  const getUserPick = (user: TScheduleUser): TSchedulePick | null =>
    userPicks[user.id] ?? null
  const getPick = (group: TScheduleGroup, user: TScheduleUser): TSchedulePick =>
    getUserPick(user) ?? getGroupPick(group)
  const getDetailsKey = (
    user: TScheduleUser,
    { shiftPatternId }: TSchedulePick
  ): string => `${user.id}|${shiftPatternId}`
  const getDetails = (user: TScheduleUser, pick: TSchedulePick): TLinkDetails =>
    fitDetails(
      {
        ...(details[getDetailsKey(user, pick)] ?? DEFAULT_DETAILS),
        daysOff: daysOff[user.id] ?? []
      },
      shiftPatterns.find(({ id }) => id === pick.shiftPatternId),
      pick.startDate
    )

  const getPeriods = (user: TScheduleUser): TPeriodPick[] =>
    periods[user.id] ?? []
  const savePeriods = (user: TScheduleUser, next: TPeriodPick[]): void =>
    setPeriods((current) => ({ ...current, [user.id]: next }))
  const handleUserPick = (
    user: TScheduleUser,
    next: TSchedulePick | null
  ): void => {
    setUserPicks((current) => ({ ...current, [user.id]: next }))
    if (next?.kind === 'periods' && getPeriods(user).length === 0) {
      savePeriods(user, [createPeriod(periodStart)])
    }
  }
  const handleUse = (
    user: TScheduleUser,
    pick: TSchedulePick,
    suggestion: TScheduleSuggestion
  ): void => {
    savePeriods(
      user,
      [
        ...(pick.kind === 'periods' ? getPeriods(user) : []),
        toSuggestedPeriod(suggestion)
      ].toSorted((a, b) => a.startDate.localeCompare(b.startDate))
    )
    setUserPicks((current) => ({
      ...current,
      [user.id]: { ...pick, kind: 'periods' }
    }))
    setSuggestionsUsed((current) => ({
      ...current,
      [user.id]: (current[user.id] ?? 0) + 1
    }))
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    onSubmit(
      Object.fromEntries(
        groups.flatMap((group) =>
          group.users.map((user) => {
            const pick = getPick(group, user)
            return [
              user.id,
              toScheduleChoice(pick, getDetails(user, pick), getPeriods(user))
            ]
          })
        )
      )
    )
  }

  const groupsToCheck = groups.filter((group) => needsCheck(group))
  const readyGroups = groups.filter((group) => !needsCheck(group))
  const groupsWithReport = groups.filter(
    ({ reportSchedule }) => reportSchedule !== null
  )
  const applyReportToAll = (): void => {
    setGroupPicks((current) => ({
      ...current,
      ...Object.fromEntries(
        groupsWithReport.map((group) => [
          group.key,
          { ...getGroupPick(group), kind: 'report' as const }
        ])
      )
    }))
    setUserPicks((current) => {
      const reportUserIds = new Set(
        groupsWithReport.flatMap(({ users }) => users.map(({ id }) => id))
      )
      return Object.fromEntries(
        Object.entries(current).filter(([userId]) => !reportUserIds.has(userId))
      )
    })
    setReportCount((count) => count + 1)
    toast.success(
      `${formatCount(countUsers(groupsWithReport), 'funcionário recebe', 'funcionários recebem')} o horário do relatório.`
    )
  }

  const renderGroup = (group: TScheduleGroup): ReactNode => {
    const groupIndex = groups.indexOf(group)

    const groupId = `${id}-group-${groupIndex}`
    const groupPick = getGroupPick(group)
    const hasLinks = group.currentPatterns.length > 0
    const rows = group.users.map((user) => {
      const pick = getPick(group, user)
      const getError = (field: string): string | undefined =>
        errors[getScheduleErrorKey(user.id, field)]
      return {
        user,
        pick,
        getError,
        shiftPattern:
          pick.kind === 'pattern'
            ? shiftPatterns.find(({ id }) => id === pick.shiftPatternId)
            : undefined,
        replaced: getReplacedLinks({
          user,
          pick,
          details: getDetails(user, pick),
          periods: getPeriods(user),
          shiftPatterns,
          periodStart
        })
      }
    })
    const follower = rows.find(({ user }) => getUserPick(user) === null)
    const hasDetails = rows.some(({ shiftPattern }) => shiftPattern)
    const countReplaced = (kind: 'ended' | 'changed' | 'removed'): number =>
      rows.reduce((total, { replaced }) => total + replaced[kind].length, 0)
    const counts = {
      ended: countReplaced('ended'),
      changed: countReplaced('changed'),
      removed: countReplaced('removed')
    }
    return (
      <section
        key={group.key}
        aria-labelledby={`${groupId}-title`}
        className="flex flex-col gap-4 rounded-lg border p-4"
      >
        <h3 id={`${groupId}-title`} className="font-medium">
          Grupo {groupIndex + 1}:{' '}
          {group.users.length <= 2
            ? group.users.map(({ name }) => name).join(' e ')
            : formatCount(group.users.length, 'funcionário', 'funcionários')}
        </h3>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Horário do relatório</dt>
          <dd>
            {group.reportSchedule
              ? group.reportSchedule.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))
              : 'Sem horário'}
          </dd>
          <dt className="text-muted-foreground">Escala atual</dt>
          <dd>{hasLinks ? group.currentPatterns.join(', ') : 'Sem escala'}</dd>
        </dl>
        <SchedulePicker
          kindResetKey={`kind-${reportCount}`}
          id={groupId}
          label="Escala do grupo"
          pick={groupPick}
          hasLinks={hasLinks}
          hasReportSchedule={group.reportSchedule !== null}
          shiftPatterns={shiftPatterns}
          errors={{
            shiftPatternId: follower?.getError('shiftPatternId'),
            startDate: follower?.getError('startDate')
          }}
          onChange={(pick) =>
            pick &&
            setGroupPicks((current) => ({
              ...current,
              [group.key]: pick
            }))
          }
        />
        {counts.ended + counts.changed + counts.removed > 0 && (
          <Alert variant="warning">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>
              Com esta escolha, {describeReplaced(counts)}. Veja quais em cada
              funcionário.
            </AlertTitle>
          </Alert>
        )}
        <Collapsible
          // The fields to fill can't start out of sight
          open={openGroups[group.key] ?? hasDetails}
          onOpenChange={(open) =>
            setOpenGroups((current) => ({
              ...current,
              [group.key]: open
            }))
          }
          className="flex flex-col gap-3"
        >
          <CollapsibleTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
              />
            }
          >
            Funcionários do grupo {groupIndex + 1}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="flex flex-col divide-y">
              {rows.map(({ user, pick, getError, shiftPattern, replaced }) => (
                <li key={user.id} className="py-4 first:pt-0 last:pb-0">
                  <div
                    role="group"
                    aria-label={user.name}
                    className="flex flex-col gap-3"
                  >
                    <SchedulePicker
                      id={`${id}-user-${user.id}`}
                      label={user.name}
                      pick={pick}
                      followsGroup={getUserPick(user) === null}
                      groupPick={groupPick}
                      hasLinks={hasLinks}
                      hasReportSchedule={group.reportSchedule !== null}
                      shiftPatterns={shiftPatterns}
                      errors={{
                        shiftPatternId: getError('shiftPatternId'),
                        startDate: getError('startDate')
                      }}
                      kindResetKey={`kind-${suggestionsUsed[user.id] ?? 0}-${reportCount}`}
                      onChange={(next) => handleUserPick(user, next)}
                    />
                    <ScheduleSuggestions
                      id={`${id}-user-${user.id}`}
                      name={user.name}
                      suggestions={user.suggestions}
                      reportMismatch={user.reportMismatch}
                      usedIds={
                        pick.kind === 'periods'
                          ? getPeriods(user).flatMap(
                              ({ usedSuggestionId }) => usedSuggestionId ?? []
                            )
                          : []
                      }
                      discardedIds={discarded[user.id] ?? []}
                      onUse={(suggestion) => handleUse(user, pick, suggestion)}
                      onDiscard={(suggestionId) =>
                        setDiscarded((current) => ({
                          ...current,
                          [user.id]: [...(current[user.id] ?? []), suggestionId]
                        }))
                      }
                      onRestore={() =>
                        setDiscarded((current) => ({
                          ...current,
                          [user.id]: []
                        }))
                      }
                    />
                    {pick.kind === 'periods' && (
                      <SchedulePeriods
                        id={`${id}-user-${user.id}`}
                        user={user}
                        periods={getPeriods(user)}
                        shiftPatterns={shiftPatterns}
                        getError={getError}
                        onChange={(next) => savePeriods(user, next)}
                      />
                    )}
                    {shiftPattern && pick.startDate && (
                      <LinkDetailsFields
                        id={`${id}-user-${user.id}`}
                        name={user.name}
                        shiftPattern={shiftPattern}
                        startDate={pick.startDate}
                        details={getDetails(user, pick)}
                        getError={getError}
                        onChange={(next) => {
                          setDetails((current) => ({
                            ...current,
                            [getDetailsKey(user, pick)]: next
                          }))
                          setDaysOff((current) => ({
                            ...current,
                            [user.id]: next.daysOff
                          }))
                        }}
                      />
                    )}
                    <ReplacedLinks {...replaced} />
                  </div>
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      </section>
    )
  }

  return (
    <StepSection
      title="Escalas"
      description={
        groupsToCheck.length === 0
          ? `O horário do relatório vale desde ${formatDate(periodStart)}. Não há nada a conferir.`
          : `Confira a escala de cada grupo. O horário do relatório vale desde ${formatDate(periodStart)}.`
      }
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
            <PendingContent pending={pending}>Continuar</PendingContent>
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
        {groupsToCheck.length > 0 && groupsWithReport.length > 0 && (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={applyReportToAll}
          >
            Usar o horário do relatório para todos
          </Button>
        )}
        {groupsToCheck.map((group) => renderGroup(group))}
        {readyGroups.length > 0 && (
          <Disclosure
            title={
              groupsToCheck.length > 0 ? 'Nada a conferir' : 'Ver as escalas'
            }
            summary={formatCount(
              countUsers(readyGroups),
              'funcionário',
              'funcionários'
            )}
            open={readyGroups.some((group) => hasGroupErrors(group))}
          >
            {readyGroups.map((group) => renderGroup(group))}
          </Disclosure>
        )}
      </form>
    </StepSection>
  )
}
