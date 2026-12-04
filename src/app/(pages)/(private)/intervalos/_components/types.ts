import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'

export type TBreaksFilters = TUsersFilterValues & {
  date: string
  time: string | null
}
