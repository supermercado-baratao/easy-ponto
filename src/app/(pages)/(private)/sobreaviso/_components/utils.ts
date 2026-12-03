import { getStandbyTypeLabel } from '@/app/utils/standby'
import { dayjs } from '@/infra/dayjs'
import type { TStandbyPeriodRow } from '@/models/standby-period/types'

// The button stays on the page after a row is removed, so the focus moves to it
export const CREATE_PERIOD_BUTTON_ID = 'create-standby-period'

export const formatDatetime = (datetime: Date): string =>
  dayjs(datetime).format('DD/MM/YYYY HH:mm')

export const getPeriodLabel = ({
  type,
  user,
  startsAt
}: Pick<TStandbyPeriodRow, 'type' | 'user' | 'startsAt'>): string =>
  `${getStandbyTypeLabel(type).toLowerCase()} de ${user.name} em ${formatDatetime(startsAt)}`
