import { CircleCheck } from 'lucide-react'

import { Header } from '@/app/components/blocks/header'
import { PageMessage } from '@/app/components/blocks/page-message'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import {
  TabsContent,
  TabsList,
  TabsTrigger
} from '@/app/components/ui/shadcn/tabs'

import { NavigationProvider, NavigationTabs } from './navigation'
import { PendingItemGroups } from './pending-item-groups'
import type { TPendingItemsPageData } from './types'
import { getPendingItemsHref } from './utils'

export const MainContent = ({
  tab,
  groups,
  totals,
  limits,
  canEdit
}: TPendingItemsPageData) => (
  <>
    <Header title="Pendências" />
    <_MainContent>
      <NavigationProvider>
        <NavigationTabs
          tab={tab}
          hrefs={{
            open: getPendingItemsHref({ tab: 'open' }),
            dismissed: getPendingItemsHref({ tab: 'dismissed' })
          }}
        >
          <TabsList>
            <TabsTrigger value="open" id="open-tab">
              Abertas ({totals.open})
            </TabsTrigger>
            <TabsTrigger value="dismissed" id="dismissed-tab">
              Dispensadas ({totals.dismissed})
            </TabsTrigger>
          </TabsList>
          <TabsContent value={tab} className="flex flex-col gap-4 pt-4">
            {groups.length > 0 && (
              <PendingItemGroups
                tab={tab}
                groups={groups}
                limits={limits}
                canEdit={canEdit}
              />
            )}
            {groups.length === 0 && tab === 'open' && (
              <PageMessage
                icon={CircleCheck}
                title="Nenhuma pendência"
                titleAs="h2"
                description="Tudo dentro do padrão por enquanto."
              />
            )}
            {groups.length === 0 && tab === 'dismissed' && (
              <p className="text-sm text-muted-foreground">
                Nenhuma pendência dispensada
              </p>
            )}
          </TabsContent>
        </NavigationTabs>
      </NavigationProvider>
    </_MainContent>
  </>
)
