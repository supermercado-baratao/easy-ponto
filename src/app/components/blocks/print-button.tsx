'use client'

import { Printer } from 'lucide-react'

import { Button } from '@/app/components/ui/shadcn/button'

// In a page header, a phone has no room for the label next to the title
export const PrintButton = ({
  iconOnlyOnPhones = false
}: {
  iconOnlyOnPhones?: boolean
}) => (
  <Button
    type="button"
    variant="outline"
    size="sm"
    className="print:hidden"
    onClick={() => print()}
  >
    <Printer aria-hidden="true" />
    <span className={iconOnlyOnPhones ? 'max-sm:sr-only' : undefined}>
      Imprimir
    </span>
  </Button>
)
