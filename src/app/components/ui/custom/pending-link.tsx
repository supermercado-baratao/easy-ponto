'use client'

import Link, { useLinkStatus } from 'next/link'
import type { ComponentProps } from 'react'

import { Loader } from './loader'

const LinkLoader = () => {
  const { pending } = useLinkStatus()
  return <Loader mode="content" open={pending} />
}

// A link to the same page with other search params, which shows no `loading.tsx`, so it covers the content while the
// page loads (#361)
export const PendingLink = ({
  children,
  ...props
}: ComponentProps<typeof Link>) => (
  <Link {...props}>
    {children}
    <LinkLoader />
  </Link>
)
