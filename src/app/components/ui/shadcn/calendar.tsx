'use client'

import { cn } from 'cn'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import * as React from 'react'
import { DayPicker } from 'react-day-picker'
import { ptBR } from 'react-day-picker/locale'

import { buttonVariants } from '@/app/components/ui/shadcn/button'

const navigationClassName = cn(
  buttonVariants({ variant: 'ghost', size: 'icon' }),
  'aria-disabled:opacity-50'
)

const Calendar = ({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: React.ComponentProps<typeof DayPicker>) => (
  <DayPicker
    data-slot="calendar"
    locale={ptBR}
    showOutsideDays={showOutsideDays}
    className={cn('p-3', className)}
    classNames={{
      months: 'relative flex flex-col gap-4',
      month: 'flex flex-col gap-3',
      nav: 'absolute inset-x-0 top-0 flex items-center justify-between',
      button_previous: navigationClassName,
      button_next: navigationClassName,
      month_caption: 'flex h-8 items-center justify-center px-8',
      caption_label: 'text-sm font-medium first-letter:uppercase',
      month_grid: 'w-full border-collapse',
      weekdays: 'flex',
      weekday: 'w-9 text-xs font-normal text-muted-foreground',
      week: 'mt-1 flex',
      day: 'size-9 p-0 text-center text-sm',
      day_button: cn(
        buttonVariants({ variant: 'ghost', size: 'icon' }),
        'size-9 font-normal in-aria-selected:bg-primary in-aria-selected:text-primary-foreground'
      ),
      today: 'rounded-lg bg-accent text-accent-foreground',
      outside: 'text-muted-foreground opacity-60',
      disabled: 'text-muted-foreground opacity-40',
      hidden: 'invisible',
      ...classNames
    }}
    components={{
      Chevron: ({ orientation, className }) =>
        orientation === 'left' ? (
          <ChevronLeftIcon className={cn('size-4', className)} />
        ) : (
          <ChevronRightIcon className={cn('size-4', className)} />
        )
    }}
    {...props}
  />
)

export { Calendar }
