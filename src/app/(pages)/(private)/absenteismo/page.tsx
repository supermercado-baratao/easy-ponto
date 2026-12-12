import { PERIOD_TOTALS_FIELDS } from '@/app/utils/period-totals'

import { MainContent } from './_components/main-content'
import { getAbsenteeismPageData } from './data'

const getFirstValue = (
  value: string | string[] | undefined
): string | undefined => (Array.isArray(value) ? value[0] : value)

const Absenteeism = async ({ searchParams }: PageProps<'/absenteismo'>) => {
  const parameters = await searchParams
  const data = await getAbsenteeismPageData(
    Object.fromEntries(
      PERIOD_TOTALS_FIELDS.map((field) => [
        field,
        getFirstValue(parameters[field])
      ])
    )
  )
  return <MainContent {...data} />
}

export default Absenteeism
