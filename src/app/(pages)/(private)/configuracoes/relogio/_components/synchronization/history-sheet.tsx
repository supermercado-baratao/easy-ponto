'use client'

import type { ReactNode } from 'react'

import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'

export const HistorySheet = ({
  description,
  children
}: {
  description: string
  children: ReactNode
}) => (
  <Sheet>
    <SheetTrigger render={<Button variant="link" className="px-0" />}>
      Ver todo o histórico
    </SheetTrigger>
    <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-4xl">
      <SheetHeader>
        <SheetTitle>Histórico das sincronizações</SheetTitle>
        <SheetDescription>{description}</SheetDescription>
      </SheetHeader>
      <div className="overflow-y-auto px-4 pb-4">{children}</div>
    </SheetContent>
  </Sheet>
)
