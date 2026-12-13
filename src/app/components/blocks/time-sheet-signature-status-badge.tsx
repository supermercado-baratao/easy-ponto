import { Badge } from '@/app/components/ui/shadcn/badge'
import { TIME_SHEET_SIGNATURE_STATUS_LABELS } from '@/app/utils/time-sheet-signature'
import type { TTimeSheetSignatureStatus } from '@/models/time-sheet-signature/utils'

const VARIANTS = {
  'not-sent': 'secondary',
  pending: 'outline',
  agreed: 'default',
  disagreed: 'destructive',
  outdated: 'outline'
} as const

export const TimeSheetSignatureStatusBadge = ({
  status
}: {
  status: TTimeSheetSignatureStatus
}) => (
  <Badge variant={VARIANTS[status]}>
    {TIME_SHEET_SIGNATURE_STATUS_LABELS[status]}
  </Badge>
)
