'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

import { Loader } from '@/app/components/ui/custom/loader'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/app/components/ui/shadcn/select'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export const UserSelect = ({
  options,
  userId,
  period
}: {
  options: { value: string; label: string }[]
  userId: string
  period: TPunchRecordPeriod
}) => {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  const handleValueChange = (value: string | null): void => {
    if (!value) return
    startTransition(() => {
      router.push(getPunchRecordsHref({ userId: value, ...period }))
    })
  }

  return (
    <>
      <Select items={options} value={userId} onValueChange={handleValueChange}>
        <SelectTrigger
          aria-label="Funcionário"
          className="w-full min-w-0 font-medium sm:w-80"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Loader mode="content" open={pending} />
    </>
  )
}
