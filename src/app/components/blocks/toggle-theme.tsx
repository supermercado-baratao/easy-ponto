'use client'

import { cn } from 'cn'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'

import { Button } from '@/app/components/ui/shadcn/button'

const Icon = () => {
  return (
    <>
      <Sun className="size-[1.2rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
      <Moon className="absolute size-[1.2rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
    </>
  )
}

export const ToggleTheme = (props: React.ComponentProps<'button'>) => {
  const { setTheme } = useTheme()

  const handleThemeChange = () => {
    setTheme((theme) => (theme === 'dark' ? 'light' : 'dark'))
  }

  return (
    <Button
      {...props}
      className={cn('cursor-pointer', props.className)}
      variant="outline"
      size="icon"
      onClick={handleThemeChange}
    >
      <Icon />
      <span className="sr-only">Mudar Tema</span>
    </Button>
  )
}
