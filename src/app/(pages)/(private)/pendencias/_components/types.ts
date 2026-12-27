import type { TAlertLimits } from '@/models/journey/types'
import type {
  TDismissedPendingItem,
  TPendingItem,
  TPendingItemType
} from '@/models/pending-item/types'

export type TPendingItemsTab = 'open' | 'dismissed'

export type TPendingItemGroup = {
  type: TPendingItemType
  total: number
  // Only of the expanded group, so the browser gets nothing of the others
  expanded: {
    items: (TPendingItem | TDismissedPendingItem)[]
    page: number
    pageCount: number
  } | null
}

export type TPendingItemsPageData = {
  tab: TPendingItemsTab
  groups: TPendingItemGroup[]
  totals: Record<TPendingItemsTab, number>
  limits: TAlertLimits
  canEdit: boolean
}
