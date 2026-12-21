'use client'

import { useId, useState } from 'react'

import { MissingRecord } from '@/app/components/blocks/missing-record'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import {
  FieldDescription,
  FieldLegend,
  FieldSet
} from '@/app/components/ui/shadcn/field'
import { Label } from '@/app/components/ui/shadcn/label'
import { getCreateHref } from '@/app/utils/create-link'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import type { TUserJobFunctionLink } from '@/models/job-function/utils'
import { getGroupLabel, sortGroupsByPath } from '@/models/user-group/utils'

const toggle = (list: string[], id: string, checked: boolean): string[] =>
  checked ? [...list, id] : list.filter((item) => item !== id)

// Controlled, since the refresh after a save hands new defaults to the same checkboxes. The hidden
// inputs send the choice, since React resets the form after the action, which takes the input of a
// checkbox back to the value it mounted with while the box keeps showing the current one (#186)
export const GroupsField = ({
  groups,
  defaultValue,
  resetKey
}: {
  groups: UserGroup[]
  defaultValue: string[]
  resetKey: number
}) => {
  const [checkedIds, setCheckedIds] = useState(defaultValue)

  return (
    <FieldSet>
      <FieldLegend variant="label">Grupos</FieldLegend>
      {groups.length > 0 && (
        <div className="flex flex-col gap-3">
          {sortGroupsByPath(groups).map((group) => (
            <Label key={group.id} className="font-normal">
              {checkedIds.includes(group.id) && (
                <input type="hidden" name="groupIds[]" value={group.id} />
              )}
              <Checkbox
                key={resetKey}
                checked={checkedIds.includes(group.id)}
                onCheckedChange={(checked) =>
                  setCheckedIds((current) => toggle(current, group.id, checked))
                }
              />
              {getGroupLabel(groups, group.id)}
            </Label>
          ))}
        </div>
      )}
      <MissingRecord
        message={
          groups.length > 0
            ? 'Não encontrou o grupo?'
            : 'Nenhum grupo cadastrado.'
        }
        linkLabel="Cadastrar grupo"
        href={getCreateHref('/grupos')}
        newTab
      />
    </FieldSet>
  )
}

export const JobFunctionsField = ({
  jobFunctions,
  defaultValue,
  resetKey
}: {
  jobFunctions: JobFunction[]
  defaultValue: TUserJobFunctionLink[]
  resetKey: number
}) => {
  const descriptionId = useId()
  const [assignedIds, setAssignedIds] = useState(() =>
    defaultValue.map(({ jobFunctionId }) => jobFunctionId)
  )
  // A function given now starts active, the usual case
  const [inactiveIds, setInactiveIds] = useState(() =>
    defaultValue
      .filter(({ active }) => !active)
      .map(({ jobFunctionId }) => jobFunctionId)
  )

  return (
    <FieldSet aria-describedby={descriptionId}>
      <FieldLegend variant="label">Outras funções</FieldLegend>
      <FieldDescription id={descriptionId}>
        As funções que o funcionário exerce além do cargo na folha. Desmarque
        &quot;Ativa&quot; quando ele deixa de exercê-la, sem perder o registro.
      </FieldDescription>
      {jobFunctions.length > 0 && (
        <div className="flex flex-col gap-3">
          {jobFunctions.map((jobFunction) => {
            const isAssigned = assignedIds.includes(jobFunction.id)
            const isActive = !inactiveIds.includes(jobFunction.id)
            return (
              <div
                key={jobFunction.id}
                className="flex items-center justify-between gap-4"
              >
                {isAssigned && (
                  <input
                    type="hidden"
                    name="jobFunctionIds[]"
                    value={jobFunction.id}
                  />
                )}
                {isAssigned && isActive && (
                  <input
                    type="hidden"
                    name="activeJobFunctionIds[]"
                    value={jobFunction.id}
                  />
                )}
                <Label className="font-normal">
                  <Checkbox
                    key={resetKey}
                    checked={isAssigned}
                    onCheckedChange={(checked) =>
                      setAssignedIds((current) =>
                        toggle(current, jobFunction.id, checked)
                      )
                    }
                  />
                  <span>
                    {jobFunction.name}{' '}
                    <span className="text-muted-foreground">
                      (nível {jobFunction.level})
                    </span>
                  </span>
                </Label>
                <Label className="font-normal">
                  <Checkbox
                    key={resetKey}
                    disabled={!isAssigned}
                    checked={isActive}
                    onCheckedChange={(checked) =>
                      setInactiveIds((current) =>
                        toggle(current, jobFunction.id, !checked)
                      )
                    }
                    aria-label={`${jobFunction.name} ativa`}
                  />
                  <span aria-hidden="true">Ativa</span>
                </Label>
              </div>
            )
          })}
        </div>
      )}
      <MissingRecord
        message={
          jobFunctions.length > 0
            ? 'Não encontrou a função?'
            : 'Nenhuma função cadastrada.'
        }
        linkLabel="Cadastrar função"
        href={getCreateHref('/funcoes')}
        newTab
      />
    </FieldSet>
  )
}
