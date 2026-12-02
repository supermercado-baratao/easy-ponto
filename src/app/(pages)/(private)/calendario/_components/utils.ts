import type { TCalendarFilters } from './types'

export const CALENDAR_PATH = '/calendario'

export const getFilterQuery = ({
  name,
  position,
  status,
  contractType,
  group,
  jobFunction
}: TCalendarFilters): Record<string, string | null> => ({
  nome: name.length > 0 ? name : null,
  cargo: position,
  funcao: jobFunction,
  grupo: group,
  situacao: status,
  contrato: contractType
})

export const getCalendarHref = ({
  period,
  userId,
  filters
}: {
  period: { mes: string } | { ano: string }
  userId: string | null
  filters: TCalendarFilters
}): string => {
  const parameters = new URLSearchParams()
  const query = { ...getFilterQuery(filters), funcionario: userId, ...period }
  for (const [key, value] of Object.entries(query)) {
    if (value) parameters.set(key, value)
  }
  return `${CALENDAR_PATH}?${parameters}`
}
