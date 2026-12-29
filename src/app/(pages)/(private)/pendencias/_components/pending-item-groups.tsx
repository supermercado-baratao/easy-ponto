import { cn } from 'cn'
import { ChevronDown } from 'lucide-react'
import Link from 'next/link'

import { buttonVariants } from '@/app/components/ui/shadcn/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/app/components/ui/shadcn/card'
import { toWallClock } from '@/infra/dayjs'
import type { TAlertLimits } from '@/models/journey/types'
import type {
  TDismissedPendingItem,
  TPendingItem,
  TPendingItemType
} from '@/models/pending-item/types'
import { isDismissible } from '@/models/pending-item/utils'

import { DismissalButton } from './dismissal-button/dismissal-button'
import { NavigationLink } from './navigation'
import type {
  TPendingItemGroup,
  TPendingItemsPageData,
  TPendingItemsTab
} from './types'
import {
  getLinkText,
  getPendingItemLabel,
  getPendingItemsHref,
  getResolvePath,
  PENDING_ITEM_GROUPS
} from './utils'

const isDismissed = (
  item: TPendingItem | TDismissedPendingItem
): item is TDismissedPendingItem => 'dismissedAt' in item

const getDismissalLabel = ({
  dismissedAt,
  dismissedByName
}: TDismissedPendingItem): string => {
  const date = toWallClock(dismissedAt).format('DD/MM/YYYY')
  return dismissedByName
    ? `Dispensada por ${dismissedByName} em ${date}`
    : `Dispensada em ${date}`
}

const PendingItemList = ({
  tab,
  type,
  expanded: { items, page, pageCount },
  limits,
  canEdit
}: {
  tab: TPendingItemsTab
  type: TPendingItemType
  expanded: NonNullable<TPendingItemGroup['expanded']>
  limits: TAlertLimits
  canEdit: boolean
}) => (
  <CardContent id={`${tab}-${type}-items`} className="flex flex-col gap-4">
    <ul className="divide-y">
      {items.map((item) => {
        const { title, description } = getPendingItemLabel(item, limits)
        const label = description ? `${title} · ${description}` : title
        // The viewer edits nothing on the pages the links lead to
        const linkText = getLinkText(item, canEdit)
        return (
          <li
            key={item.key}
            className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
          >
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{title}</span>
              {description && (
                <span className="text-sm text-muted-foreground">
                  {description}
                </span>
              )}
              {isDismissed(item) && (
                <span className="text-xs text-muted-foreground">
                  {getDismissalLabel(item)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <Link
                href={getResolvePath(item, canEdit)}
                className={buttonVariants({
                  variant: 'outline',
                  size: 'sm'
                })}
                aria-label={`${linkText}: ${label}`}
              >
                {linkText}
              </Link>
              {canEdit && isDismissible(item) && (
                <DismissalButton
                  mode={isDismissed(item) ? 'restore' : 'dismiss'}
                  itemKey={item.key}
                  itemLabel={label}
                  focusTargetId={`${tab}-tab`}
                />
              )}
            </div>
          </li>
        )
      })}
    </ul>
    {pageCount > 1 && (
      <nav
        aria-label={`Páginas de ${PENDING_ITEM_GROUPS[type].title}`}
        className="flex items-center justify-between gap-4"
      >
        {page > 1 ? (
          <NavigationLink
            href={getPendingItemsHref({ tab, type, page: page - 1 })}
            className={buttonVariants({ variant: 'outline' })}
          >
            Anterior
          </NavigationLink>
        ) : (
          <span />
        )}
        <span className="text-sm text-muted-foreground">
          Página {page} de {pageCount}
        </span>
        {page < pageCount ? (
          <NavigationLink
            href={getPendingItemsHref({ tab, type, page: page + 1 })}
            className={buttonVariants({ variant: 'outline' })}
          >
            Próxima
          </NavigationLink>
        ) : (
          <span />
        )}
      </nav>
    )}
  </CardContent>
)

export const PendingItemGroups = ({
  tab,
  groups,
  limits,
  canEdit
}: Pick<TPendingItemsPageData, 'tab' | 'groups' | 'limits' | 'canEdit'>) =>
  groups.map(({ type, total, expanded }) => {
    const { title, description } = PENDING_ITEM_GROUPS[type]
    const titleId = `${tab}-${type}-title`
    return (
      <Card key={type} role="region" aria-labelledby={titleId}>
        <CardHeader>
          <CardTitle>
            <h2 id={titleId}>
              <NavigationLink
                href={getPendingItemsHref(expanded ? { tab } : { tab, type })}
                aria-expanded={!!expanded}
                aria-controls={expanded ? `${tab}-${type}-items` : undefined}
                className="flex items-center justify-between gap-2 rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {title} ({total})
                <ChevronDown
                  aria-hidden
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform',
                    expanded && 'rotate-180'
                  )}
                />
              </NavigationLink>
            </h2>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        {expanded && (
          <PendingItemList
            tab={tab}
            type={type}
            expanded={expanded}
            limits={limits}
            canEdit={canEdit}
          />
        )}
      </Card>
    )
  })
