'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useTransition } from 'react'

import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { Label } from '@/app/components/ui/shadcn/label'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import type { TActivityFilters } from './types'

const PATH = '/atividades'

export const ActivitiesFilter = ({
  period,
  filters,
  actorNames,
  users,
  typeOptions
}: {
  period: TPunchRecordPeriod
  filters: TActivityFilters
  actorNames: string[]
  users: { id: string; name: string }[]
  // Built on the server, so the labels of every field stay out of the client bundle
  typeOptions: { value: string; label: string }[]
}) => {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  // The native GET puts every field in the URL, even the empty ones
  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const parameters = new URLSearchParams()
    const formData = new FormData(event.currentTarget)
    for (const [key, value] of formData) {
      if (typeof value === 'string' && value.trim()) {
        parameters.set(key, value.trim())
      }
    }
    const query = parameters.toString()
    startTransition(() => {
      router.push(query ? `${PATH}?${query}` : PATH)
    })
  }

  return (
    <>
      <form
        key={JSON.stringify({ ...period, ...filters })}
        action={PATH}
        role="search"
        aria-label="Filtros"
        onSubmit={handleSubmit}
        className="flex flex-wrap items-end gap-4"
      >
        <div className="grid gap-3">
          <Label htmlFor="inicio">Início</Label>
          <FieldInput
            id="inicio"
            name="inicio"
            type="date"
            required
            defaultValue={period.initialDate}
            className="w-36"
          />
        </div>
        <div className="grid gap-3">
          <Label htmlFor="fim">Fim</Label>
          <FieldInput
            id="fim"
            name="fim"
            type="date"
            required
            defaultValue={period.finalDate}
            className="w-36"
          />
        </div>
        <Select
          name="membro"
          label="Membro"
          placeholder="Membro"
          options={[
            { value: null, label: 'Todos' },
            ...actorNames.map((name) => ({ value: name, label: name }))
          ]}
          defaultValue={filters.actorName}
          className="w-56"
        />
        <Select
          name="funcionario"
          label="Funcionário"
          placeholder="Funcionário"
          options={[
            { value: null, label: 'Todos' },
            ...users.map(({ id, name }) => ({ value: id, label: name }))
          ]}
          defaultValue={filters.userId}
          className="w-64"
        />
        <Select
          name="tipo"
          label="Tipo"
          placeholder="Tipo"
          options={[{ value: null, label: 'Todos' }, ...typeOptions]}
          defaultValue={filters.entityType}
          className="w-64"
        />
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
      </form>
      <Loader mode="content" open={pending} />
    </>
  )
}
