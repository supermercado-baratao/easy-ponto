'use client'

import { Button } from '@/app/components/ui/shadcn/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from '@/app/components/ui/shadcn/empty'

// The button opens the form of the header's create button: a form of its own here would unmount along with
// the empty list when its save brings the first record, before it shows the result (#301)
export const EmptyList = ({
  title,
  description,
  create
}: {
  title: string
  description?: string
  create?: { label: string; buttonId: string }
}) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyTitle>{title}</EmptyTitle>
      {description && <EmptyDescription>{description}</EmptyDescription>}
    </EmptyHeader>
    {create && (
      <EmptyContent>
        <Button
          aria-haspopup="dialog"
          onClick={() =>
            document.querySelector<HTMLElement>(`#${create.buttonId}`)?.click()
          }
        >
          {create.label}
        </Button>
      </EmptyContent>
    )}
  </Empty>
)
