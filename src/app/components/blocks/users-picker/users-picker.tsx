import { UsersFilter } from '@/app/components/blocks/users-filter'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import {
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSet
} from '@/app/components/ui/shadcn/field'
import { Label } from '@/app/components/ui/shadcn/label'
import type { JobFunction, UserGroup } from '@/infra/database/types'

import type { TUsersPicker } from './use-users-picker'

// The filter has a form of its own, so this sits outside the form it serves, which sends the marks in hidden inputs
export const UsersPicker = ({
  id,
  picker: { filters, listed, selected, filter, toggle, selectAll, clear },
  description,
  positions,
  groups,
  jobFunctions,
  error
}: {
  id: string
  picker: TUsersPicker
  description: string
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  error?: string
}) => {
  const errorId = `${id}-users-error`

  return (
    // A fieldset takes no aria-invalid, so it gets the focus and the description of its error itself
    <FieldSet
      tabIndex={-1}
      data-invalid={!!error}
      aria-describedby={error ? errorId : undefined}
    >
      <FieldLegend variant="label">Funcionários</FieldLegend>
      <FieldDescription>{description}</FieldDescription>
      {/* Above the list, since the focus scrolls to the top of the section and a long list would hide it (#322) */}
      {error && <FieldError id={errorId}>{error}</FieldError>}
      <UsersFilter
        idPrefix={`${id}-`}
        onFilter={filter}
        positions={positions}
        groups={groups}
        jobFunctions={jobFunctions}
        filters={filters}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Always mounted, so a screen reader also reads the result of a filter that finds no one */}
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {listed.length > 0
            ? `${selected.length} de ${listed.length} marcados`
            : 'Nenhum funcionário encontrado com esses filtros'}
        </p>
        {listed.length > 0 && (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={selectAll}
            >
              Marcar todos
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={clear}>
              Desmarcar todos
            </Button>
          </div>
        )}
      </div>
      {listed.length > 0 && (
        <div className="flex max-h-72 flex-col gap-3 overflow-y-auto rounded-lg border p-3">
          {listed.map((user) => (
            <Label key={user.id} className="font-normal">
              <Checkbox
                checked={selected.includes(user.id)}
                onCheckedChange={(checked) => toggle(user.id, checked)}
              />
              {user.name}
            </Label>
          ))}
        </div>
      )}
    </FieldSet>
  )
}
