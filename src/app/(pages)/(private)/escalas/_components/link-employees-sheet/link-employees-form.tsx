'use client'

import { TriangleAlert } from 'lucide-react'
import {
  Fragment,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'

import { DaysOffField } from '@/app/components/blocks/days-off-field'
import {
  type TUsersFilterValues,
  UsersFilter
} from '@/app/components/blocks/users-filter'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import {
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSet
} from '@/app/components/ui/shadcn/field'
import { Label } from '@/app/components/ui/shadcn/label'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import { filterSheetUsers, type TSheetUser } from '@/app/utils/sheet-users'
import {
  formatDayTimes,
  formatFirstWeekDaysOff
} from '@/app/utils/shift-pattern'
import type {
  JobFunction,
  TShiftPatternWithVersions,
  UserGroup
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  getRotationStageCount,
  listFirstWeekDaysOff
} from '@/models/shift-assignment/utils'
import {
  DAYS_PER_WEEK,
  getStageLabel,
  getWeekLabel,
  getWeeklyCycleDay,
  isWeekly,
  selectVersionInEffect
} from '@/models/shift-pattern/utils'

import { linkEmployees } from './actions'
import type { TLinkEmployeesFormValues, TLinkEmployeesState } from './types'

const NO_FILTERS: TUsersFilterValues = {
  name: '',
  position: null,
  status: null,
  contractType: null,
  group: null,
  jobFunction: null
}

const formatCount = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`

// The date shows a start left on its default by mistake (#361)
const getSavedMessage = ({
  created,
  closed,
  name = '1 funcionário',
  startDate
}: {
  created: number
  closed: number
  name?: string
  startDate: string
}): string => {
  const since = `a escala desde ${dayjs(startDate).format('DD/MM/YYYY')}`
  const message =
    created === 1
      ? `${name} segue ${since}`
      : `${created} funcionários seguem ${since}`
  if (closed === 0) return `${message}!`
  return closed === 1
    ? `${message}, e 1 vínculo encerrado!`
    : `${message}, e ${closed} vínculos encerrados!`
}

// A pattern that starts later can't be linked before its first version, and one with an end can't be linked past it
const getDefaultValues = (
  shiftPattern: TShiftPatternWithVersions,
  today: string
): TLinkEmployeesFormValues => {
  const firstStartDate = shiftPattern.versions.at(-1)?.startDate ?? today
  return {
    startDate: firstStartDate > today ? firstStartDate : today,
    endDate: shiftPattern.endDate ?? '',
    closeCurrent: 'false'
  }
}

export const LinkEmployeesForm = ({
  shiftPattern,
  users,
  positions,
  groups,
  jobFunctions,
  today,
  onSaved
}: {
  shiftPattern: TShiftPatternWithVersions
  users: TSheetUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  today: string
  onSaved: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const usersErrorId = `${id}-users-error`
  const contentReference = useRef<HTMLDivElement>(null)
  const refusedReference = useRef<HTMLDivElement>(null)
  const organization = { groups, jobFunctions }
  const [defaultValues] = useState(() => getDefaultValues(shiftPattern, today))
  const [filters, setFilters] = useState(NO_FILTERS)
  const [selected, setSelected] = useState<string[]>([])
  const [cycleDays, setCycleDays] = useState<Record<string, string>>({})
  const [startWeeks, setStartWeeks] = useState<Record<string, string>>({})
  const [rotationStages, setRotationStages] = useState<Record<string, string>>(
    {}
  )
  const [userDaysOff, setUserDaysOff] = useState<Record<string, string[]>>({})
  const [startDate, setStartDate] = useState(defaultValues.startDate ?? today)
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TLinkEmployeesState,
      formData: FormData
    ): Promise<TLinkEmployeesState> => {
      const result = await linkEmployees(previousState, formData)
      if (result.values?.startDate !== undefined) {
        setStartDate(result.values.startDate)
      }
      return result
    },
    {}
  )
  const values = state.values ?? defaultValues
  const errors = state.errors
  const refused = state.data?.refused ?? []

  useEffect(() => {
    if (pending) return
    if (state.success && state.data) {
      if (state.data.refused.length > 0) {
        refusedReference.current?.focus()
        return
      }
      toast.success(
        getSavedMessage({
          ...state.data,
          name:
            selected.length === 1
              ? users.find(({ id }) => id === selected[0])?.name
              : undefined,
          startDate
        })
      )
      onSaved()
      return
    }
    if (state.errors) {
      contentReference.current
        ?.querySelector<HTMLElement>(
          '[aria-invalid="true"], [data-invalid="true"]'
        )
        ?.focus()
      return
    }
    showActionError(state)
  }, [pending, state, onSaved])

  const version = selectVersionInEffect(
    shiftPattern.versions,
    startDate || today
  )
  const cycleDayOptions =
    version?.days.map((day) => ({
      value: String(day.cycleDay),
      label: `Dia ${day.cycleDay}: ${formatDayTimes(day)}`
    })) ?? []
  // A weekly pattern follows the weekday, so it only asks for the week, and only when it has many (#299)
  const weekly = isWeekly(shiftPattern)
  const weeks = version ? Math.max(version.cycleLength / DAYS_PER_WEEK, 1) : 1
  const weekOptions = Array.from({ length: weeks }, (_, index) => ({
    value: String(index + 1),
    label: `Semana ${getWeekLabel(index + 1)}`
  }))
  // Each employee starts in a stage of the monthly rotation, so a stage keeps its people (#300)
  const stageCount = getRotationStageCount(shiftPattern)
  const stageOptions = Array.from({ length: stageCount }, (_, index) => ({
    value: String(index + 1),
    label: `Etapa ${getStageLabel(index + 1)}`
  }))
  const getRotationStage = (userId: string): string =>
    stageCount === 0 ? '' : (rotationStages[userId] ?? '1')
  const getStartWeek = (userId: string): string =>
    weekOptions.some(({ value }) => value === startWeeks[userId])
      ? startWeeks[userId]
      : '1'
  // A day the version in effect doesn't have goes empty, so the save asks for it again
  const getCycleDay = (userId: string): string | null => {
    if (weekly) {
      if (!startDate) return null
      const week = Number(getStartWeek(userId))
      return String(getWeeklyCycleDay(week, startDate))
    }
    const cycleDay = cycleDays[userId]
    return cycleDayOptions.some(({ value }) => value === cycleDay)
      ? cycleDay
      : null
  }
  const listedIds = new Set(
    filterSheetUsers(users, filters, organization).map(({ id }) => id)
  )
  // The employees marked stay on the screen after another filter, so what is saved is always in sight
  const shown = users.filter(
    (user) => listedIds.has(user.id) || selected.includes(user.id)
  )
  const marked = users.filter((user) => selected.includes(user.id))
  const refusedNames = refused.map(({ userId, message }) => ({
    userId,
    message,
    name: users.find((user) => user.id === userId)?.name ?? 'Funcionário'
  }))

  const toggle = (userId: string, checked: boolean): void =>
    setSelected((current) =>
      checked ? [...current, userId] : current.filter((item) => item !== userId)
    )

  return (
    <>
      <div
        ref={contentReference}
        className="flex flex-col gap-6 overflow-y-auto px-4"
      >
        {refusedNames.length > 0 && (
          <Alert
            ref={refusedReference}
            tabIndex={-1}
            variant="destructive"
            className="outline-none"
          >
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>Nenhum vínculo foi salvo</AlertTitle>
            <AlertDescription>
              <p>
                {refusedNames.length === 1
                  ? 'Um funcionário foi recusado. Desmarque-o ou corrija o vínculo e salve de novo.'
                  : `${refusedNames.length} funcionários foram recusados. Desmarque-os ou corrija os vínculos e salve de novo.`}
              </p>
              <ul className="list-disc pl-4">
                {refusedNames.map(({ userId, name, message }) => (
                  <li key={userId}>{`${name}: ${message}`}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        <form
          id={formId}
          action={formAction}
          noValidate
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="shiftPatternId" value={shiftPattern.id} />
          <div className="grid grid-cols-2 gap-x-2">
            <FormField
              id={`${id}-start-date`}
              name="startDate"
              type="date"
              label="Início"
              defaultValue={values.startDate}
              onChange={(event) => setStartDate(event.currentTarget.value)}
              error={errors?.startDate}
            />
            <FormField
              id={`${id}-end-date`}
              name="endDate"
              type="date"
              label="Fim (opcional)"
              description="Deixe vazio enquanto os funcionários seguirem a escala."
              defaultValue={values.endDate}
              error={errors?.endDate}
            />
          </div>
          <div className="grid gap-2">
            <Label className="font-normal">
              <Checkbox
                // React resets the form after the action, so the box mounts again with the typed value
                key={values.closeCurrent}
                name="closeCurrent"
                value="true"
                uncheckedValue="false"
                defaultChecked={values.closeCurrent === 'true'}
                aria-describedby={`${id}-close-current-description`}
              />
              Encerrar os vínculos em vigor
            </Label>
            <p
              id={`${id}-close-current-description`}
              className="text-sm text-muted-foreground"
            >
              Os vínculos de cada funcionário marcado que estiverem em vigor no
              início terminam na véspera, de qualquer escala. Um vínculo que
              começa no início ou depois continua e impede o novo.
            </p>
          </div>
          {/* The boxes and the cycle days sit outside this form, since the filter has a form of its own between them */}
          {marked.map((user) => (
            <Fragment key={user.id}>
              <input type="hidden" name="userIds[]" value={user.id} />
              <input
                type="hidden"
                name="cycleStartDays[]"
                value={weekly ? '' : (getCycleDay(user.id) ?? '')}
              />
              <input
                type="hidden"
                name="startWeeks[]"
                value={weekly ? getStartWeek(user.id) : ''}
              />
              <input
                type="hidden"
                name="rotationStages[]"
                value={getRotationStage(user.id)}
              />
              <input
                type="hidden"
                name="userDaysOff[]"
                value={(userDaysOff[user.id] ?? []).join(',')}
              />
            </Fragment>
          ))}
        </form>
        {/* A fieldset takes no aria-invalid, so it gets the focus and the description of its error itself */}
        <FieldSet
          tabIndex={-1}
          data-invalid={!!errors?.userIds}
          aria-describedby={errors?.userIds ? usersErrorId : undefined}
        >
          <FieldLegend variant="label">Funcionários</FieldLegend>
          <FieldDescription>
            {weekly
              ? 'Marque quem entra na escala e a folga fixa de cada um, os dias da semana em que folga além das folgas da escala.'
              : 'Marque quem entra na escala, o dia do ciclo de cada um no início, que define as suas folgas, e a folga fixa, os dias da semana em que folga além delas.'}
          </FieldDescription>
          <UsersFilter
            idPrefix={`${id}-`}
            onFilter={setFilters}
            positions={positions}
            groups={groups}
            jobFunctions={jobFunctions}
            filters={filters}
            withStatus={false}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Always mounted, so a screen reader also reads the result of a filter that finds no one */}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {listedIds.size > 0
                ? `${formatCount(selected.length, 'marcado', 'marcados')}, ${formatCount(listedIds.size, 'encontrado', 'encontrados')}`
                : 'Nenhum funcionário encontrado com esses filtros'}
            </p>
            {listedIds.size > 0 && (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSelected((current) => [
                      ...current,
                      ...[...listedIds].filter((id) => !current.includes(id))
                    ])
                  }
                >
                  Marcar os encontrados
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelected([])}
                >
                  Desmarcar todos
                </Button>
              </div>
            )}
          </div>
          {shown.length > 0 && (
            <div className="flex max-h-112 flex-col gap-3 overflow-y-auto rounded-lg border p-3">
              {shown.map((user) => {
                const checked = selected.includes(user.id)
                const cycleDay = getCycleDay(user.id)
                const refusal = refused.find(({ userId }) => userId === user.id)
                const missing = !!errors?.cycleStartDays && cycleDay === null
                return (
                  <div
                    key={user.id}
                    role="group"
                    aria-label={user.name}
                    className="flex flex-col gap-2"
                  >
                    <Label className="font-normal">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) => toggle(user.id, value)}
                      />
                      {user.name}
                    </Label>
                    {checked && (
                      <div className="flex flex-wrap items-start gap-x-4 gap-y-1 pl-6">
                        {!weekly && (
                          // The days come from the version in effect, so another version resets the select
                          <Select
                            resetKey={version?.id ?? 'none'}
                            id={`${id}-cycle-day-${user.id}`}
                            label="Dia do ciclo no início"
                            placeholder="Selecione o dia do ciclo"
                            options={cycleDayOptions}
                            defaultValue={cycleDay}
                            onValueChange={(value) =>
                              setCycleDays((current) => ({
                                ...current,
                                [user.id]: value === null ? '' : value
                              }))
                            }
                            error={
                              missing
                                ? 'Selecione o dia do ciclo'
                                : refusal?.message
                            }
                            className="w-72"
                          />
                        )}
                        {weekly && weeks > 1 && (
                          <Select
                            resetKey={version?.id ?? 'none'}
                            id={`${id}-start-week-${user.id}`}
                            label="Semana no início"
                            placeholder="Selecione a semana"
                            options={weekOptions}
                            defaultValue={getStartWeek(user.id)}
                            onValueChange={(value) =>
                              setStartWeeks((current) => ({
                                ...current,
                                [user.id]: value === null ? '1' : value
                              }))
                            }
                            error={errors?.startWeeks}
                            className="w-48"
                          />
                        )}
                        {stageCount > 0 && (
                          <Select
                            id={`${id}-rotation-stage-${user.id}`}
                            label="Etapa no início"
                            placeholder="Selecione a etapa"
                            options={stageOptions}
                            defaultValue={getRotationStage(user.id)}
                            resetKey="rotation-stage"
                            onValueChange={(value) =>
                              setRotationStages((current) => ({
                                ...current,
                                [user.id]: value === null ? '1' : value
                              }))
                            }
                            error={errors?.rotationStages}
                            className="w-48"
                          />
                        )}
                        <DaysOffField
                          id={`${id}-days-off-${user.id}`}
                          legend={`Folga fixa de ${user.name}`}
                          value={userDaysOff[user.id] ?? []}
                          onChange={(value) =>
                            setUserDaysOff((current) => ({
                              ...current,
                              [user.id]: value
                            }))
                          }
                          error={
                            errors?.userDaysOff &&
                            (userDaysOff[user.id] ?? []).length >= DAYS_PER_WEEK
                              ? errors.userDaysOff
                              : undefined
                          }
                          compact
                        />
                        {version && cycleDay !== null && startDate && (
                          <p className="text-sm text-muted-foreground sm:mt-8">
                            {formatFirstWeekDaysOff(
                              listFirstWeekDaysOff({
                                version,
                                startDate,
                                cycleStartDay: Number(cycleDay),
                                daysOff: (userDaysOff[user.id] ?? []).map(
                                  Number
                                )
                              }),
                              version.cycleLength
                            )}
                          </p>
                        )}
                        {weekly && refusal && (
                          <p className="w-full text-sm text-destructive">
                            {refusal.message}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          {errors?.userIds && (
            <FieldError id={usersErrorId}>{errors.userIds}</FieldError>
          )}
        </FieldSet>
      </div>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}
