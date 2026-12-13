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
  HelpCircle,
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

import type { TSidebarCounts } from './types'

type TNavItem = {
  section: 'primary' | 'secondary'
  groups: {
    name: string
    items: {
      title: string
      path: string
      icon: LucideIcon
      editOnly?: boolean
      count?: keyof TSidebarCounts
    }[]
  }[]
}

export const navItems: TNavItem[] = [
  {
    section: 'primary',
    groups: [
      {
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
      }
    ]
  },
  {
    section: 'secondary',
    groups: [
      {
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
            path: '/configuracoes',
            icon: Settings,
            editOnly: true
          },
          {
            title: 'Ajuda',
            path: '/ajuda',
            icon: HelpCircle
          }
        ]
      }
    ]
  }
]
