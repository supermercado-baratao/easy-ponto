import { Badge } from '@/app/components/ui/shadcn/badge'
import { getEmployeeRequestStatusLabel } from '@/app/utils/employee-request'

const VARIANTS = {
  pending: 'outline',
  approved: 'default',
  refused: 'destructive',
  cancelled: 'secondary'
} as const

export const EmployeeRequestStatusBadge = ({ status }: { status: string }) => (
  <Badge variant={VARIANTS[status as keyof typeof VARIANTS] ?? 'outline'}>
    {getEmployeeRequestStatusLabel(status)}
  </Badge>
)
