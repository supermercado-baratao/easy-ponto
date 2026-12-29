import { useState } from 'react'

import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import { filterSheetUsers, type TSheetUser } from '@/app/utils/sheet-users'
import type { JobFunction, UserGroup } from '@/infra/database/types'

const getIds = (users: TSheetUser[]): string[] => users.map(({ id }) => id)

export type TUsersPicker = {
  filters: TUsersFilterValues
  listed: TSheetUser[]
  selected: string[]
  filter: (filters: TUsersFilterValues) => void
  toggle: (userId: string, checked: boolean) => void
  selectAll: () => void
  clear: () => void
}

// Kept apart from the list, so the marks stay while a preview replaces it
export const useUsersPicker = ({
  users,
  groups,
  jobFunctions,
  defaultFilters,
  defaultSelected
}: {
  users: TSheetUser[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  defaultFilters: TUsersFilterValues
  // Everyone the filters find, unless given
  defaultSelected?: string[]
}): TUsersPicker => {
  const organization = { groups, jobFunctions }
  const [filters, setFilters] = useState(defaultFilters)
  const listed = filterSheetUsers(users, filters, organization)
  const [selected, setSelected] = useState(() =>
    getIds(
      defaultSelected
        ? listed.filter(({ id }) => defaultSelected.includes(id))
        : listed
    )
  )

  return {
    filters,
    listed,
    selected,
    // Filtering marks everyone it finds, so only the employees on the screen are ever marked
    filter: (nextFilters): void => {
      setFilters(nextFilters)
      setSelected(getIds(filterSheetUsers(users, nextFilters, organization)))
    },
    toggle: (userId, checked): void => {
      setSelected((current) =>
        checked
          ? [...current, userId]
          : current.filter((item) => item !== userId)
      )
    },
    selectAll: (): void => {
      setSelected(getIds(listed))
    },
    clear: (): void => {
      setSelected([])
    }
  }
}
