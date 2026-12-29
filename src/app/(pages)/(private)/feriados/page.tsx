import { SCHEDULE_HOLIDAY_PARAMETER } from '@/app/utils/holiday'

import { MainContent } from './_components/main-content'
import { getHolidaysPageData } from './data'

const Holidays = async ({ searchParams }: PageProps<'/feriados'>) => {
  const parameters = await searchParams
  const { ano } = parameters
  const scheduleDate = parameters[SCHEDULE_HOLIDAY_PARAMETER]
  const data = await getHolidaysPageData({
    year: Array.isArray(ano) ? ano[0] : ano,
    scheduleDate: Array.isArray(scheduleDate) ? scheduleDate[0] : scheduleDate
  })
  return <MainContent {...data} />
}

export default Holidays
