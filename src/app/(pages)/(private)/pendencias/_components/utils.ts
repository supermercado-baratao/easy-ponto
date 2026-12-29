import { COMPANY_SETUP_STEP_LABELS } from '@/app/utils/company-setup'
import {
  EMPLOYEE_REQUEST_TYPE_LABELS,
  EMPLOYEE_REQUESTS_PATH,
  getEmployeeRequestSubject
} from '@/app/utils/employee-request'
import { getScheduleHolidayHref } from '@/app/utils/holiday'
import { getAlertLabel } from '@/app/utils/journey-alert'
import { getRestRestrictionLabel } from '@/app/utils/rest-restriction'
import {
  getRegimeLimitLabel,
  getSundayRestLabel,
  getWeeklyRestLabel
} from '@/app/utils/schedule-break'
import { COMPANY_SETUP_STEP_PATHS, SETTINGS_PATHS } from '@/app/utils/settings'
import { formatSynchronizationTime } from '@/app/utils/synchronization'
import {
  formatSignatureMonth,
  getSignaturesPath
} from '@/app/utils/time-sheet-signature'
import { STATUS_PARAMS } from '@/app/utils/user-status'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TAlertLimits } from '@/models/journey/types'
import { SCHEDULE_AGENDA_DAYS } from '@/models/journey/utils'
import { MAX_WORKDAYS_IN_A_ROW } from '@/models/journey-regime/utils'
import type {
  TDismissedPendingItem,
  TPendingItem,
  TPendingItemType
} from '@/models/pending-item/types'
import {
  PENDING_ITEM_TYPES,
  PUNCH_ALERT_DAYS
} from '@/models/pending-item/utils'
import { OVERDUE_SYNCHRONIZATION_HOURS } from '@/models/synchronization/utils'
import {
  BLOCKED_DAYS_BEFORE_REST,
  VACATION_DEADLINE_WARNING_DAYS
} from '@/models/vacation-plan/utils'

import type { TPendingItemGroup, TPendingItemsTab } from './types'

export const PENDING_ITEM_GROUPS: Record<
  TPendingItemType,
  // The slug names the group in the URL
  { slug: string; title: string; description: string }
> = {
  'company-setup': {
    slug: 'configuracao-da-empresa',
    title: 'Configuração da empresa',
    description: 'O que falta para o Easy Ponto calcular a jornada.'
  },
  'device-swap': {
    slug: 'troca-do-relogio',
    title: 'Troca do relógio',
    description:
      'O agente de sincronização encontrou um relógio de ponto diferente do cadastrado no endereço, e as sincronizações dele são recusadas até a troca ser confirmada ou recusada.'
  },
  'overdue-synchronization': {
    slug: 'sincronizacao',
    title: 'Sincronização com o relógio',
    description: `Relógios de ponto que não sincronizam com sucesso há mais de ${OVERDUE_SYNCHRONIZATION_HOURS} horas: as batidas desse tempo ainda não chegaram. Confira o erro da última sincronização e se o agente de sincronização está ligado na loja.`
  },
  'employee-request': {
    slug: 'solicitacoes',
    title: 'Solicitações dos funcionários',
    description:
      'Inclusões de batida e justificativas de ausência que os funcionários pediram em Meu Ponto e esperam a aprovação ou a recusa.'
  },
  'user-without-schedule': {
    slug: 'sem-escala',
    title: 'Funcionários sem escala',
    description:
      'Funcionários ativos sem nenhuma escala em vigor hoje: os dias deles não são calculados.'
  },
  'unnamed-user': {
    slug: 'sem-nome',
    title: 'Ex-funcionários sem nome',
    description:
      'Ex-funcionários com batidas no relógio que não estão mais cadastrados nele nem têm o nome no AFD: o nome aparece se a pessoa for cadastrada no relógio de novo.'
  },
  'dismissed-on-device': {
    slug: 'desligados-no-relogio',
    title: 'Desligados no relógio',
    description:
      'Funcionários desligados que continuam cadastrados no relógio de ponto e ainda conseguem bater o ponto nele. Remova-os do relógio em Funcionários.'
  },
  'incomplete-contract': {
    slug: 'contratos-sem-limite',
    title: 'Contratos sem o limite de horas',
    description:
      'Funcionários de tempo parcial, aprendizes e estagiários ativos sem o limite do contrato: sem ele, os limites do contrato não são verificados e a hora extra do tempo parcial é calculada como a do tempo integral.'
  },
  'contract-limit': {
    slug: 'acima-do-contrato',
    title: 'Escalas acima do contrato',
    description:
      'Funcionários cuja escala, de hoje até o fim do próximo mês, passa do limite diário ou semanal do contrato, e menores de 18 anos escalados para o trabalho noturno, das 22:00 às 05:00 (CLT, art. 404). Conta os ajustes do dia e as regras de folga.'
  },
  'regime-limit': {
    slug: 'acima-do-regime',
    title: 'Escalas acima do regime de jornada',
    description:
      'Escalas em vigor de hoje até o fim do próximo mês que passam do limite diário do regime de jornada, ou do próprio limite, e funcionários cuja escala passa do limite semanal, conferido pelo vínculo de cada um, com a folga fixa descontada.'
  },
  'holiday-limit': {
    slug: 'feriados',
    title: 'Feriados acima do limite',
    description:
      'Feriados de hoje até o fim do próximo mês em que a escala do funcionário passa do limite de horas no feriado do regime de jornada. Ajuste o dia no calendário para encurtar o turno ou dar folga.'
  },
  'schedule-alert': {
    slug: 'alertas-da-escala',
    title: 'Alertas da escala',
    description: `Dias de hoje até daqui a ${SCHEDULE_AGENDA_DAYS - 1} dias em que a escala passa dos limites das regras da jornada ou do limite diário, juntos por funcionário e tipo de alerta. A escala que já passa do limite diário aparece só em Escalas acima do regime de jornada. Um alerta dispensado só volta se piorar.`
  },
  'punch-alert': {
    slug: 'alertas-das-batidas',
    title: 'Alertas das batidas',
    description: `Dias até ontem, dentro dos últimos ${PUNCH_ALERT_DAYS}, em que as batidas passam dos limites da CLT das regras da jornada (o intervalo, o descanso entre jornadas e as horas extras do dia) ou dos limites do tipo de contrato e do menor de 18 anos.`
  },
  'extra-minutes': {
    slug: 'minutos-extras',
    title: 'Minutos extras fora da tolerância',
    description:
      'Funcionários que repetem, neste mês ou no anterior, dias com poucos minutos de hora extra não planejada, em geral por bater o ponto um pouco antes da entrada ou depois da saída. Conta os dias até ontem, dentro do período aberto do banco de horas, e começa por quem tem mais dias. Os minutos continuam contando como hora extra. O limite de minutos e o mínimo de dias ficam em Regras da jornada.'
  },
  'odd-punches': {
    slug: 'batidas-impares',
    title: 'Batidas ímpares',
    description: `Dias até ontem com um número ímpar de batidas, em geral uma batida esquecida, desde o início do período aberto do banco de horas (sem banco de horas, nos últimos ${PUNCH_ALERT_DAYS} dias): o par sem a saída não conta como horas trabalhadas. Inclua a batida que falta ou desconsidere a que sobra, ou dispense a pendência se o dia estiver certo.`
  },
  'repeated-punch': {
    slug: 'batidas-repetidas',
    title: 'Batidas repetidas',
    description: `Batidas do mesmo funcionário no mesmo minuto em mais de um relógio, desde o início do período aberto do banco de horas (sem banco de horas, nos últimos ${PUNCH_ALERT_DAYS} dias). As duas ficam guardadas e entram no cálculo do dia até você desconsiderar uma delas.`
  },
  'unscheduled-holiday': {
    slug: 'feriados-sem-escala',
    title: 'Trabalho em feriado sem escala',
    description: `Feriados de folga, até ontem, em que o funcionário bateu o ponto sem ter sido escalado, desde o início do período aberto do banco de horas (sem banco de horas, nos últimos ${PUNCH_ALERT_DAYS} dias). Escale quem devia trabalhar ou desconsidere as batidas feitas por engano, ou dispense a pendência se o dia estiver certo.`
  },
  'unmoved-rest': {
    slug: 'folgas-nao-movidas',
    title: 'Folgas não movidas',
    description:
      'Folgas da escala, de hoje até o fim do próximo mês, que as regras de folga mandam mover e ainda não têm um ajuste do dia.'
  },
  'weekly-rest': {
    slug: 'descansos-semanais',
    title: 'Descansos semanais abaixo do regime',
    description: `Semanas e meses, de hoje até o fim do próximo mês, em que o funcionário tem menos descansos que o regime de jornada, contando a escala, os ajustes do dia e as regras de folga. Na média do mês e com a folga movida compensada no mesmo mês, também as sequências de mais de ${MAX_WORKDAYS_IN_A_ROW} dias de trabalho.`
  },
  'sunday-rest': {
    slug: 'domingos',
    title: 'Funcionários sem domingo de descanso',
    description:
      'Funcionários que, de hoje até o fim do próximo mês, passam o intervalo do regime de jornada sem uma folga no domingo. Para as funcionárias, vale o intervalo das mulheres.'
  },
  'unjustified-absence': {
    slug: 'faltas',
    title: 'Faltas que podem virar folga',
    description:
      'Faltas injustificadas deste mês que o regime de jornada deixa trocar por uma folga do mês ainda não concedida. Sem a troca, a falta segue o tratamento de quando não há folga a usar.'
  },
  'vacation-deadline': {
    slug: 'ferias-a-vencer',
    title: 'Férias a vencer',
    description: `Funcionários cujo período concessivo termina em até ${VACATION_DEADLINE_WARNING_DAYS} dias sem todos os dias de férias planejados. As férias tiradas depois do prazo são pagas em dobro.`
  },
  'outdated-collective-vacation': {
    slug: 'ferias-coletivas-desatualizadas',
    title: 'Férias coletivas desatualizadas',
    description:
      'Férias coletivas em andamento ou futuras que mudariam se fossem salvas de novo, por uma alteração nos funcionários, nas faltas, nas justificativas ou nos feriados. Em Férias, edite e salve as férias coletivas para recalcular.'
  },
  'collective-vacation-start': {
    slug: 'inicio-das-ferias-coletivas',
    title: 'Férias coletivas antes de uma folga',
    description: `Funcionários cujas férias coletivas começam nos ${BLOCKED_DAYS_BEFORE_REST} dias antes de uma folga da escala, o que a CLT proíbe (art. 134, § 3º). Mude a data das férias coletivas ou ajuste a escala, ou dispense a pendência se a contabilidade aceitar a data.`
  },
  'outdated-termination': {
    slug: 'rescisoes',
    title: 'Rescisões desatualizadas',
    description:
      'Saldos do banco de horas fechados no desligamento que mudaram com uma alteração nos dados, como as batidas, as justificativas, os ajustes ou o regime de jornada. No relatório de horas, recalcule ou mantenha o saldo salvo.'
  },
  'time-sheet-signature': {
    slug: 'espelhos-sem-assinatura',
    title: 'Espelhos de ponto sem assinatura',
    description:
      'Meses enviados para assinatura em que funcionários ainda não responderam pelo Meu Ponto, contando os que responderam antes de uma mudança nas batidas, nas justificativas ou nos totais do mês, que voltam para assinatura.'
  },
  'time-sheet-disagreement': {
    slug: 'discordancias-do-espelho',
    title: 'Discordâncias do espelho de ponto',
    description:
      'Funcionários que discordaram do espelho de ponto do mês, com o comentário. Corrija o que estiver errado, e o mês volta para assinatura, ou dispense a pendência se o espelho estiver certo.'
  },
  'rest-restriction-break': {
    slug: 'restricoes-entre-funcionarios',
    title: 'Restrições entre funcionários quebradas',
    description:
      'Dias, de hoje até o fim do próximo mês, em que as folgas quebram uma restrição entre funcionários das regras de folga.'
  }
}

export const getPendingItemLabel = (
  item: TPendingItem,
  limits: TAlertLimits
): { title: string; description: string | null } => {
  switch (item.type) {
    case 'company-setup': {
      return { title: COMPANY_SETUP_STEP_LABELS[item.step], description: null }
    }
    case 'device-swap': {
      return {
        title: 'Outro relógio encontrado',
        description: `${item.deviceName} · número de fabricação ${item.serialNumber}`
      }
    }
    case 'overdue-synchronization': {
      return {
        title: `Batidas de ${item.deviceName} desatualizadas`,
        description: item.lastSucceededAt
          ? `Última sincronização com sucesso em ${formatSynchronizationTime(item.lastSucceededAt)}`
          : 'Nenhuma sincronização com sucesso até agora'
      }
    }
    case 'employee-request': {
      return {
        title: item.user.name,
        description: `${EMPLOYEE_REQUEST_TYPE_LABELS[item.requestType]} · ${getEmployeeRequestSubject({ ...item, type: item.requestType })}`
      }
    }
    case 'user-without-schedule': {
      return {
        title: item.user.name,
        description: 'Sem escala em vigor hoje'
      }
    }
    case 'unnamed-user': {
      return {
        title: item.user.name,
        description: item.lastPunchDate
          ? `Última batida em ${dayjs(item.lastPunchDate).format('DD/MM/YYYY')}`
          : null
      }
    }
    case 'dismissed-on-device': {
      return {
        title: item.user.name,
        description: 'Ainda cadastrado no relógio'
      }
    }
    case 'incomplete-contract': {
      return {
        title: item.user.name,
        description: 'Sem o limite do contrato'
      }
    }
    case 'contract-limit': {
      return {
        title: item.user.name,
        description: getContractLimitLabel(item)
      }
    }
    case 'regime-limit': {
      const description = `A partir de ${dayjs(item.date).format('DD/MM/YYYY')} · ${getRegimeLimitLabel(item)}`
      return item.user
        ? {
            title: item.user.name,
            description: `${item.shiftPattern.name} · ${description}`
          }
        : { title: item.shiftPattern.name, description }
    }
    case 'holiday-limit': {
      return {
        title: item.user.name,
        description: `${dayjs(item.date).format('ddd, DD/MM')} · ${item.holidayName} · Escala de ${minutesToTime(item.minutes)}, acima do limite de ${minutesToTime(item.limitMinutes)}`
      }
    }
    case 'schedule-alert': {
      const days = item.dates.map((date) => dayjs(date).format('ddd DD/MM'))
      return {
        title: item.user.name,
        description: `${getAlertLabel(item.alert, limits, item.dailyLimit)} · ${days.join(', ')}`
      }
    }
    case 'punch-alert': {
      return {
        title: item.user.name,
        description: `${dayjs(item.date).format('ddd, DD/MM')} · ${getAlertLabel(item.alert, limits)}`
      }
    }
    case 'extra-minutes': {
      return {
        title: item.user.name,
        description: `${formatSignatureMonth(item.month)} · ${item.days === 1 ? '1 dia' : `${item.days} dias`} · ${minutesToTime(item.minutes)} no total`
      }
    }
    case 'odd-punches': {
      return {
        title: item.user.name,
        description: `${dayjs(item.date).format('ddd, DD/MM')} · ${item.punches === 1 ? '1 batida' : `${item.punches} batidas`}`
      }
    }
    case 'repeated-punch': {
      return {
        title: item.user.name,
        description: `${dayjs(item.date).format('ddd, DD/MM')} às ${minutesToTime(item.time)} · ${item.deviceNames.join(' e ')}`
      }
    }
    case 'unscheduled-holiday': {
      return {
        title: item.user.name,
        description: `${dayjs(item.date).format('ddd, DD/MM')} · ${item.holidayName} · ${item.punches === 1 ? '1 batida' : `${item.punches} batidas`} · ${minutesToTime(item.worked)} trabalhadas`
      }
    }
    case 'unmoved-rest': {
      return {
        title: item.user.name,
        description: `${dayjs(item.date).format('ddd, DD/MM')} · ${item.ruleName}`
      }
    }
    case 'weekly-rest': {
      return {
        title: item.user.name,
        description: getWeeklyRestLabel(item)
      }
    }
    case 'sunday-rest': {
      return {
        title: item.user.name,
        description: getSundayRestLabel(item)
      }
    }
    case 'unjustified-absence': {
      return {
        title: item.user.name,
        description: `${dayjs(item.date).format('ddd, DD/MM')} · ${item.availableRests === 1 ? '1 folga a conceder' : `${item.availableRests} folgas a conceder`} no mês`
      }
    }
    case 'vacation-deadline': {
      return {
        title: item.user.name,
        description: `Prazo até ${dayjs(item.date).format('DD/MM/YYYY')} · ${item.remainingDays === 1 ? '1 dia de férias' : `${item.remainingDays} dias de férias`} sem planejar`
      }
    }
    case 'outdated-collective-vacation': {
      return {
        title: item.groupName ?? 'Toda a empresa',
        description: `${dayjs(item.startDate).format('DD/MM/YYYY')} a ${dayjs(item.endDate).format('DD/MM/YYYY')}`
      }
    }
    case 'collective-vacation-start': {
      return {
        title: item.user.name,
        description: `Início em ${dayjs(item.date).format('ddd, DD/MM/YYYY')}`
      }
    }
    case 'outdated-termination': {
      return {
        title: item.user.name,
        description: `Desligamento em ${dayjs(item.date).format('DD/MM/YYYY')}`
      }
    }
    case 'time-sheet-signature': {
      const awaiting =
        item.awaiting === 1
          ? '1 funcionário sem responder'
          : `${item.awaiting} funcionários sem responder`
      return {
        title: formatSignatureMonth(item.month),
        description:
          item.outdated === 0
            ? awaiting
            : `${awaiting}, ${item.outdated} por uma mudança no mês`
      }
    }
    case 'time-sheet-disagreement': {
      return {
        title: item.user.name,
        description: `${formatSignatureMonth(item.month)} · ${item.comment}`
      }
    }
    case 'rest-restriction-break': {
      return {
        title: getRestRestrictionLabel(item.restriction),
        description: `${dayjs(item.date).format('ddd, DD/MM')} · De folga: ${item.users.map(({ name }) => name).join(', ')}`
      }
    }
  }
}

const getContractLimitLabel = (
  item: Extract<TPendingItem, { type: 'contract-limit' }>
): string => {
  const start = `A partir de ${dayjs(item.date).format('ddd, DD/MM')}`
  const days = item.count === 1 ? '1 dia' : `${item.count} dias`
  const duration = `${item.count === 1 ? 'de' : 'de até'} ${minutesToTime(item.minutes)}`
  const limitMinutes = minutesToTime(item.limitMinutes ?? 0)
  switch (item.alert) {
    case 'contract-daily-limit': {
      return `${start} · ${days} ${duration}, acima do limite diário de ${limitMinutes} do contrato`
    }
    case 'contract-weekly-limit': {
      const weeks = item.count === 1 ? '1 semana' : `${item.count} semanas`
      return `${start} · ${weeks} ${duration}, acima das ${limitMinutes} semanais do contrato`
    }
    case 'minor-night-work': {
      return `${start} · ${days} com trabalho noturno de menor de 18 anos`
    }
  }
}

const withName = (path: string, name: string): string =>
  `${path}?${new URLSearchParams({ nome: name }).toString()}`

const getMonthRecordsPath = (userId: string, date: string): string => {
  const month = dayjs(date)
  return `/registros-de-ponto?${new URLSearchParams({
    funcionario: userId,
    inicio: month.startOf('month').format('YYYY-MM-DD'),
    fim: month.endOf('month').format('YYYY-MM-DD')
  }).toString()}`
}

export const getResolvePath = (
  item: TPendingItem,
  canEdit: boolean
): string => {
  switch (item.type) {
    case 'unscheduled-holiday': {
      // The viewer can't open the form that schedules the employees
      if (!canEdit) return getMonthRecordsPath(item.user.id, item.date)
      return item.adjusted
        ? `/calendario?${new URLSearchParams({ mes: item.date.slice(0, 7), funcionario: item.user.id }).toString()}`
        : getScheduleHolidayHref(item.date)
    }
    case 'company-setup': {
      return COMPANY_SETUP_STEP_PATHS[item.step]
    }
    case 'device-swap':
    case 'overdue-synchronization': {
      return SETTINGS_PATHS.device
    }
    case 'employee-request': {
      return EMPLOYEE_REQUESTS_PATH
    }
    case 'user-without-schedule':
    case 'incomplete-contract': {
      return withName('/funcionarios', item.user.name)
    }
    case 'dismissed-on-device': {
      return `/funcionarios?${new URLSearchParams({
        nome: item.user.name,
        situacao: STATUS_PARAMS.dismissed
      }).toString()}`
    }
    case 'unnamed-user': {
      const parameters = new URLSearchParams({ funcionario: item.user.id })
      if (item.lastPunchDate) {
        const month = dayjs(item.lastPunchDate)
        parameters.set('inicio', month.startOf('month').format('YYYY-MM-DD'))
        parameters.set('fim', month.endOf('month').format('YYYY-MM-DD'))
      }
      return `/registros-de-ponto?${parameters.toString()}`
    }
    case 'regime-limit': {
      return item.user
        ? `/calendario?${new URLSearchParams({ mes: item.date.slice(0, 7), funcionario: item.user.id }).toString()}`
        : '/escalas'
    }
    case 'holiday-limit': {
      return `/calendario?${new URLSearchParams({ mes: item.date.slice(0, 7), funcionario: item.user.id }).toString()}`
    }
    case 'schedule-alert': {
      return withName('/expedientes', item.user.name)
    }
    case 'unmoved-rest':
    case 'contract-limit':
    case 'weekly-rest':
    case 'sunday-rest': {
      return `/calendario?${new URLSearchParams({ mes: item.date.slice(0, 7), funcionario: item.user.id }).toString()}`
    }
    case 'punch-alert':
    case 'odd-punches':
    case 'repeated-punch':
    case 'unjustified-absence': {
      return getMonthRecordsPath(item.user.id, item.date)
    }
    case 'extra-minutes': {
      return getMonthRecordsPath(item.user.id, item.month)
    }
    case 'vacation-deadline':
    case 'collective-vacation-start': {
      return `/ferias?${new URLSearchParams({ ano: item.date.slice(0, 4) }).toString()}`
    }
    case 'outdated-collective-vacation': {
      return `/ferias?${new URLSearchParams({ ano: item.startDate.slice(0, 4) }).toString()}`
    }
    case 'outdated-termination': {
      return `/relatorio-de-horas?${new URLSearchParams({
        inicio: item.startDate,
        fim: dayjs(item.date).endOf('month').format('YYYY-MM-DD')
      }).toString()}`
    }
    case 'time-sheet-signature':
    case 'time-sheet-disagreement': {
      return getSignaturesPath(item.month)
    }
    case 'rest-restriction-break': {
      return `/calendario?${new URLSearchParams({ mes: item.date.slice(0, 7), funcionario: item.users[0].id }).toString()}`
    }
  }
}

// Nothing in the app fixes these (a punch alert and the extra minutes are days already worked), so their link only shows the
// case, even to an editor
const VIEW_ONLY_PENDING_ITEM_TYPES: ReadonlySet<TPendingItemType> = new Set([
  'unnamed-user',
  'punch-alert',
  'extra-minutes'
])

export const getLinkText = (
  { type }: Pick<TPendingItem, 'type'>,
  canEdit: boolean
): string =>
  canEdit && !VIEW_ONLY_PENDING_ITEM_TYPES.has(type) ? 'Resolver' : 'Ver'

export const PENDING_ITEMS_PER_PAGE = 20

const DISMISSED_TAB_PARAM = 'dispensadas'

export const getTabFromParameter = (
  parameter: string | undefined
): TPendingItemsTab =>
  parameter === DISMISSED_TAB_PARAM ? 'dismissed' : 'open'

export const getTypeFromParameter = (
  parameter: string | undefined
): TPendingItemType | null =>
  PENDING_ITEM_TYPES.find(
    (type) => PENDING_ITEM_GROUPS[type].slug === parameter
  ) ?? null

export const getPendingItemsHref = ({
  tab,
  type,
  page = 1
}: {
  tab: TPendingItemsTab
  type?: TPendingItemType
  page?: number
}): string => {
  const parameters = new URLSearchParams()
  if (tab === 'dismissed') parameters.set('aba', DISMISSED_TAB_PARAM)
  if (type) parameters.set('grupo', PENDING_ITEM_GROUPS[type].slug)
  if (type && page > 1) parameters.set('pagina', String(page))
  const query = parameters.toString()
  return query ? `/pendencias?${query}` : '/pendencias'
}

// A page past the last one is the last one, so dismissing the only item of a page shows the one before it
export const paginateGroups = (
  items: (TPendingItem | TDismissedPendingItem)[],
  expanded: { type: TPendingItemType | null; page: number }
): TPendingItemGroup[] =>
  Map.groupBy(items, ({ type }) => type)
    .entries()
    .map(([type, groupItems]) => {
      const total = groupItems.length
      if (type !== expanded.type) return { type, total, expanded: null }
      const pageCount = Math.ceil(total / PENDING_ITEMS_PER_PAGE)
      const page = Number.isSafeInteger(expanded.page)
        ? Math.min(Math.max(expanded.page, 1), pageCount)
        : 1
      const start = (page - 1) * PENDING_ITEMS_PER_PAGE
      return {
        type,
        total,
        expanded: {
          items: groupItems.slice(start, start + PENDING_ITEMS_PER_PAGE),
          page,
          pageCount
        }
      }
    })
    .toArray()
