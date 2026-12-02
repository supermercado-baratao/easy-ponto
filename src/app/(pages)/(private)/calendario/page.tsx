import { MainContent } from './_components/main-content'
import { YearContent } from './_components/year-content'
import { getCalendarPageData, getCalendarYearPageData } from './data'

const getFirstValue = (
  value: string | string[] | undefined
): string | undefined => (Array.isArray(value) ? value[0] : value)

const Calendar = async ({ searchParams }: PageProps<'/calendario'>) => {
  const {
    mes,
    ano,
    funcionario,
    nome,
    cargo,
    situacao,
    contrato,
    grupo,
    funcao
  } = await searchParams
  const parameters = {
    userId: getFirstValue(funcionario),
    name: getFirstValue(nome),
    position: getFirstValue(cargo),
    status: getFirstValue(situacao),
    contractType: getFirstValue(contrato),
    group: getFirstValue(grupo),
    jobFunction: getFirstValue(funcao)
  }
  if (ano !== undefined) {
    const data = await getCalendarYearPageData({
      ...parameters,
      year: getFirstValue(ano)
    })
    return <YearContent {...data} />
  }
  const data = await getCalendarPageData({
    ...parameters,
    month: getFirstValue(mes)
  })
  return <MainContent {...data} />
}

export default Calendar
