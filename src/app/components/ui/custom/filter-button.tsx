'use client'

import { useFormStatus } from 'react-dom'

import { Button } from '@/app/components/ui/shadcn/button'

import { Loader } from './loader'

// Submits a `next/form` filter and covers the content while the page loads, since a navigation that only changes the
// search params shows no `loading.tsx`
export const FilterButton = () => {
  const { pending } = useFormStatus()
  return (
    <>
      <Button type="submit" variant="outline">
        Filtrar
      </Button>
      <Loader mode="content" open={pending} />
    </>
  )
}
