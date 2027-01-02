import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import type { TJourneyDay } from '@/models/journey/types'

export const UnscheduledDays = ({
  days,
  canEdit
}: {
  days: TJourneyDay[]
  canEdit: boolean
}) => {
  const count = days.filter(
    ({ journey }) => journey.kind === 'no-schedule'
  ).length
  if (count === 0) return null
  return (
    <Alert variant="warning">
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>
        {count === 1
          ? '1 dia do período está sem escala'
          : `${count} dias do período estão sem escala`}
      </AlertTitle>
      <AlertDescription>
        <p>
          Sem ela, não há como calcular faltas, atrasos e horas extras.{' '}
          {canEdit && (
            <Link href="/escalas" className="underline">
              Vincular a uma escala
            </Link>
          )}
        </p>
      </AlertDescription>
    </Alert>
  )
}
