import { cn } from 'cn'
import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import type { TSectionSummary } from './utils'

export const SectionSummaries = ({
  summaries
}: {
  summaries: TSectionSummary[]
}) => (
  <ul className="flex flex-col">
    {summaries.map(({ title, path, items }) => (
      <li
        key={path}
        className="grid gap-2 border-t py-4 text-sm md:grid-cols-[12rem_minmax(0,1fr)] md:gap-10"
      >
        <Link
          href={path}
          className="font-medium underline-offset-4 hover:underline"
        >
          {title}
        </Link>
        <ul className="flex flex-col gap-1">
          {items.map(({ text, warning }) => (
            <li
              key={text}
              className={cn(
                'flex items-start gap-2',
                warning
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-muted-foreground'
              )}
            >
              {warning && (
                <TriangleAlert
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
              )}
              {text}
            </li>
          ))}
        </ul>
      </li>
    ))}
  </ul>
)
