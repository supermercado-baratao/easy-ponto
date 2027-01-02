import '@/app/styles/globals.css'

import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'

import { ThemeProvider } from '../components/providers/theme-provider'
import { Toaster } from '../components/ui/shadcn/sonner'
import { TooltipProvider } from '../components/ui/shadcn/tooltip'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin']
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin']
})

export const metadata: Metadata = {
  title: 'Easy Ponto',
  description:
    'Aplicação completa para controle de ponto e organização de jornadas de trabalho'
}

const RootLayout = ({
  children
}: Readonly<{
  children: React.ReactNode
}>) => {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      suppressHydrationWarning
    >
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider delay={300}>{children}</TooltipProvider>
          {/* On the right a toast would cover the title of the panel that is open, and the default 4 seconds end before
          a longer one is read */}
          <Toaster position="top-center" duration={6000} closeButton />
        </ThemeProvider>
      </body>
    </html>
  )
}

export default RootLayout
