import { ArrowLeft, Clock } from 'lucide-react'
import Link from 'next/link'

import { SignOutButton } from '@/app/components/blocks/sign-out/sign-out-button'
import { ToggleTheme } from '@/app/components/blocks/toggle-theme'
import { buttonVariants } from '@/app/components/ui/shadcn/button'

import { getPlatformLayoutData } from './data'

// Outside the company pages: the platform admin sees no company's data from here (#255)
const Layout = async ({
  children
}: Readonly<{
  children: React.ReactNode
}>) => {
  const { homePath } = await getPlatformLayoutData()

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="flex items-center gap-2 font-semibold tracking-tight">
            <Clock aria-hidden className="size-5" />
            Easy Ponto
          </span>
          <div className="flex items-center gap-2">
            {homePath && (
              <Link
                href={homePath}
                className={buttonVariants({ variant: 'ghost' })}
              >
                <ArrowLeft aria-hidden="true" />
                Voltar para a empresa
              </Link>
            )}
            <ToggleTheme />
            <SignOutButton />
          </div>
        </div>
      </header>
      <div className="relative flex flex-1 flex-col">{children}</div>
    </div>
  )
}

export default Layout
