import {
  BriefcaseBusiness,
  Calculator,
  Calendar,
  CalendarDays,
  CalendarSync,
  CalendarX2,
  ChartColumn,
  ChartGantt,
  CircleAlert,
  ClipboardCheck,
  Clock,
  Clock12,
  ClockPlus,
  FileClock,
  FilePenLine,
  FolderTree,
  History,
  Hourglass,
  LayoutDashboard,
  LucideIcon,
  MessageSquareText,
  PhoneCall,
  Settings,
  Sigma,
  TreePalm,
  UserCheck,
  UserCog,
  Users,
  UserX
} from 'lucide-react'

import { SETTINGS_PATHS } from '@/app/utils/settings'

import type { TSidebarCounts } from './types'

export type TNavSubItem = {
  title: string
  path: string
  editOnly?: boolean
}

// An item with sub-items leads to the first one, so it has no path of its own
export type TNavItem = {
  title: string
  icon: LucideIcon
  count?: keyof TSidebarCounts
  editOnly?: boolean
} & ({ path: string } | { items: TNavSubItem[] })

export type TNavGroup = {
  // Kept in the cookie of the closed groups, so it doesn't change with the name
  id: string
  name: string
  items: TNavItem[]
}

export const navGroups: TNavGroup[] = [
  {
    id: 'application',
    name: 'Aplicação',
    items: [
      {
        title: 'Dashboard',
        path: '/dashboard',
        icon: LayoutDashboard
      },
      {
        title: 'Pendências',
        path: '/pendencias',
        icon: CircleAlert,
        count: 'pendingItems'
      },
      {
        title: 'Solicitações',
        path: '/solicitacoes',
        icon: MessageSquareText,
        count: 'employeeRequests'
      },
      {
        title: 'Ponto Diário',
        path: '/ponto-diario',
        icon: UserCheck
      },
      {
        title: 'Registros de Ponto',
        path: '/registros-de-ponto',
        icon: Clock
      },
      {
        title: 'Espelho de Ponto',
        path: '/espelho-de-ponto',
        icon: FileClock
      },
      {
        title: 'Assinaturas do Espelho',
        path: '/assinaturas',
        icon: FilePenLine
      },
      {
        title: 'Calendário',
        path: '/calendario',
        icon: Calendar
      },
      {
        title: 'Férias',
        path: '/ferias',
        icon: TreePalm
      },
      {
        title: 'Sobreaviso e Prontidão',
        path: '/sobreaviso',
        icon: PhoneCall
      }
    ]
  },
  {
    id: 'reports',
    name: 'Relatórios',
    items: [
      {
        title: 'Relatório de Horas',
        path: '/relatorio-de-horas',
        icon: ChartColumn
      },
      {
        title: 'Totais do Período',
        path: '/totais-do-periodo',
        icon: Sigma
      },
      {
        title: 'Absenteísmo',
        path: '/absenteismo',
        icon: UserX
      },
      {
        title: 'Relatório da Contabilidade',
        path: '/relatorio-da-contabilidade',
        icon: Calculator
      },
      {
        title: 'Relatório da Escala',
        path: '/relatorio-da-escala',
        icon: ChartGantt
      },
      {
        title: 'Intervalos',
        path: '/intervalos',
        icon: Hourglass
      }
    ]
  },
  {
    id: 'registry',
    name: 'Cadastro',
    items: [
      {
        title: 'Funcionários',
        path: '/funcionarios',
        icon: Users
      },
      {
        title: 'Grupos',
        path: '/grupos',
        icon: FolderTree
      },
      {
        title: 'Funções',
        path: '/funcoes',
        icon: BriefcaseBusiness
      },
      {
        title: 'Escalas',
        path: '/escalas',
        icon: CalendarSync
      },
      {
        title: 'Regras de Folga',
        path: '/regras-de-folga',
        icon: CalendarX2
      },
      {
        title: 'Expedientes',
        path: '/expedientes',
        icon: Clock12
      },
      {
        title: 'Feriados',
        path: '/feriados',
        icon: CalendarDays
      },
      {
        title: 'Tipos de Justificativa',
        path: '/tipos-de-justificativa',
        icon: ClipboardCheck
      },
      {
        title: 'Motivos de Batida',
        path: '/motivos-de-batida',
        icon: ClockPlus
      }
    ]
  },
  {
    id: 'system',
    name: 'Sistema',
    items: [
      {
        title: 'Membros',
        path: '/membros',
        icon: UserCog,
        editOnly: true
      },
      {
        title: 'Atividades',
        path: '/atividades',
        icon: History,
        editOnly: true
      },
      {
        title: 'Configurações',
        icon: Settings,
        editOnly: true,
        items: [
          { title: 'Visão geral', path: SETTINGS_PATHS.overview },
          { title: 'Empresa', path: SETTINGS_PATHS.company },
          { title: 'Relógio de ponto', path: SETTINGS_PATHS.device },
          { title: 'Regras da jornada', path: SETTINGS_PATHS.journeyRules },
          {
            title: 'Adicionais de hora extra',
            path: SETTINGS_PATHS.overtimeBands
          },
          { title: 'Regime de jornada', path: SETTINGS_PATHS.regime },
          { title: 'Importação', path: SETTINGS_PATHS.import }
        ]
      }
    ]
  }
]
