import Link from 'next/link'

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from '@/app/components/ui/shadcn/breadcrumb'
import { Separator } from '@/app/components/ui/shadcn/separator'
import { SidebarTrigger } from '@/app/components/ui/shadcn/sidebar'

export const Header = ({
  title,
  parent,
  isTrail = !!parent,
  children
}: {
  title: string
  parent?: { title: string; path: string }
  // A page that shows the trail has its h1 in the content
  isTrail?: boolean
  children?: React.ReactNode
}) => {
  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1 print:hidden" />
        <Separator
          orientation="vertical"
          className="mx-2 data-[orientation=vertical]:h-4 print:hidden"
        />
        <div className="flex w-full items-center justify-between gap-2">
          {isTrail ? (
            <Breadcrumb>
              <BreadcrumbList>
                {parent && (
                  <>
                    <BreadcrumbItem>
                      <BreadcrumbLink render={<Link href={parent.path} />}>
                        {parent.title}
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                  </>
                )}
                <BreadcrumbItem>
                  <BreadcrumbPage>{title}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          ) : (
            <h1 className="text-base font-medium">{title}</h1>
          )}
          {children}
        </div>
      </div>
    </header>
  )
}
