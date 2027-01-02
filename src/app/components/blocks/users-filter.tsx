'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, type ReactNode, useTransition } from 'react'

import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { Label } from '@/app/components/ui/shadcn/label'
import {
  CONTRACT_TYPE_LABELS,
  CONTRACT_TYPE_PARAMS
} from '@/app/utils/contract-type'
import { STATUS_LABELS, STATUS_PARAMS } from '@/app/utils/user-status'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import { CONTRACT_TYPES, USER_STATUSES } from '@/models/user/utils'
import { getGroupLabel, sortGroupsByPath } from '@/models/user-group/utils'

const STATUS_OPTIONS = [
  { value: null, label: 'Ativos' },
  ...USER_STATUSES.map((status) => ({
    value: STATUS_PARAMS[status],
    label: STATUS_LABELS[status]
  })),
  { value: STATUS_PARAMS.all, label: 'Todos' }
]

const CONTRACT_TYPE_OPTIONS = [
  { value: null, label: 'Todos' },
  ...CONTRACT_TYPES.map((contractType) => ({
    value: CONTRACT_TYPE_PARAMS[contractType],
    label: CONTRACT_TYPE_LABELS[contractType]
  }))
]

export type TUsersFilterValues = {
  name: string
  position: string | null
  status: string | null
  contractType: string | null
  group: string | null
  jobFunction: string | null
}

const readFilters = (formData: FormData): TUsersFilterValues => {
  const read = (name: string): string | null => {
    const value = formData.get(name)
    return typeof value === 'string' && value.trim() ? value.trim() : null
  }
  return {
    name: read('nome') ?? '',
    position: read('cargo'),
    status: read('situacao'),
    contractType: read('contrato'),
    group: read('grupo'),
    jobFunction: read('funcao')
  }
}

// `path` filters through the URL, and `onFilter` without it, inside a sheet that keeps its own state
export const UsersFilter = <T extends TUsersFilterValues>({
  path,
  onFilter,
  idPrefix = '',
  positions,
  groups,
  jobFunctions,
  filters,
  withStatus = true,
  children
}: (
  | { path: string; onFilter?: never }
  | { path?: never; onFilter: (filters: TUsersFilterValues) => void }
) & {
  // The ids must differ when the page's filter and a sheet's are both on the page
  idPrefix?: string
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: T
  // A sheet that lists only the active employees has no status to filter
  withStatus?: boolean
  children?: ReactNode
}) => {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  // The native GET puts every field in the URL, even the empty ones and the defaults
  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    if (onFilter) {
      onFilter(readFilters(formData))
      return
    }
    const parameters = new URLSearchParams()
    for (const [key, value] of formData) {
      if (typeof value === 'string' && value.trim()) {
        parameters.set(key, value.trim())
      }
    }
    const query = parameters.toString()
    startTransition(() => {
      router.push(query ? `${path}?${query}` : path)
    })
  }

  return (
    <>
      {/* The key resets the uncontrolled fields when the filters change through a link or the history. Without
      the URL the fields already hold what was submitted, and a new key would take the focus away */}
      <form
        key={path ? JSON.stringify(filters) : undefined}
        action={path}
        role="search"
        aria-label="Filtros"
        onSubmit={handleSubmit}
        className="grid items-end gap-4 min-[22.5rem]:grid-cols-2 sm:flex sm:flex-wrap"
      >
        <div className="grid gap-3 min-[22.5rem]:col-span-2">
          <Label htmlFor={`${idPrefix}nome`}>Nome</Label>
          <FieldInput
            id={`${idPrefix}nome`}
            name="nome"
            type="search"
            defaultValue={filters.name}
            className="sm:w-64"
          />
        </div>
        <Select
          id={`${idPrefix}cargo`}
          name="cargo"
          label="Cargo na folha"
          placeholder="Cargo na folha"
          options={[
            { value: null, label: 'Todos' },
            ...positions.map((position) => ({
              value: position,
              label: position
            }))
          ]}
          defaultValue={filters.position}
          className="w-full sm:w-56"
        />
        {jobFunctions.length > 0 && (
          <Select
            id={`${idPrefix}funcao`}
            name="funcao"
            label="Função"
            placeholder="Função"
            options={[
              { value: null, label: 'Todas' },
              ...jobFunctions.map(({ name }) => ({ value: name, label: name }))
            ]}
            defaultValue={filters.jobFunction}
            className="w-full sm:w-56"
          />
        )}
        {groups.length > 0 && (
          <Select
            id={`${idPrefix}grupo`}
            name="grupo"
            label="Grupo"
            placeholder="Grupo"
            options={[
              { value: null, label: 'Todos' },
              ...sortGroupsByPath(groups).map((group) => ({
                value: group.name,
                label: getGroupLabel(groups, group.id)
              }))
            ]}
            defaultValue={filters.group}
            className="w-full sm:w-56"
          />
        )}
        {withStatus && (
          <Select
            id={`${idPrefix}situacao`}
            name="situacao"
            label="Situação"
            placeholder="Situação"
            options={STATUS_OPTIONS}
            defaultValue={filters.status}
            className="w-full sm:w-44"
          />
        )}
        <Select
          id={`${idPrefix}contrato`}
          name="contrato"
          label="Contrato"
          placeholder="Contrato"
          options={CONTRACT_TYPE_OPTIONS}
          defaultValue={filters.contractType}
          className="w-full sm:w-56"
        />
        {children}
        <Button
          type="submit"
          variant="outline"
          className="min-[22.5rem]:max-sm:col-span-2"
        >
          Filtrar
        </Button>
      </form>
      <Loader mode="content" open={pending} />
    </>
  )
}
