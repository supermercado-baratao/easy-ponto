import {
  CalendarDays,
  ChevronRight,
  CircleAlert,
  Clock,
  Hourglass,
  MessageSquareText,
  UserCheck
} from 'lucide-react'
import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { MainContent } from '@/app/components/ui/custom/main-content'

import { getDashboardData } from './data'

const SHORTCUTS = [
  {
    title: 'Ponto Diário',
    description: 'Quem está trabalhando, atrasou ou faltou hoje.',
    path: '/ponto-diario',
    icon: UserCheck
  },
  {
    title: 'Registros de Ponto',
    description: 'As batidas e as horas de cada funcionário.',
    path: '/registros-de-ponto',
    icon: Clock
  },
  {
    title: 'Pendências',
    description: 'O que falta conferir ou corrigir.',
    path: '/pendencias',
    icon: CircleAlert
  },
  {
    title: 'Solicitações',
    description: 'Os pedidos que os funcionários fizeram.',
    path: '/solicitacoes',
    icon: MessageSquareText
  },
  {
    title: 'Calendário',
    description: 'As folgas e os horários do mês.',
    path: '/calendario',
    icon: CalendarDays
  },
  {
    title: 'Relatório de Horas',
    description: 'O saldo do banco de horas e as horas a pagar.',
    path: '/relatorio-de-horas',
    icon: Hourglass
  }
]

const Dashboard = async () => {
  await getDashboardData()
  return (
    <>
      <Header title="Dashboard" />
      <MainContent>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {SHORTCUTS.map(({ title, description, path, icon: Icon }) => (
            <li key={path}>
              <Link
                href={path}
                className="flex h-full items-center gap-3 rounded-lg border p-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Icon
                  aria-hidden="true"
                  className="size-5 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium">{title}</span>
                  <span className="block text-muted-foreground">
                    {description}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      </MainContent>
    </>
  )
}

export default Dashboard
