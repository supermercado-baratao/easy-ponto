import { cn } from 'cn'

import { Button } from '@/app/components/ui/shadcn/button'

export const IMPORT_STEPS = [
  { key: 'file', label: 'Arquivo' },
  { key: 'registrations', label: 'Cadastros' },
  { key: 'schedules', label: 'Escalas' },
  { key: 'punches', label: 'Conferência' },
  { key: 'review', label: 'Revisão' }
] as const

export type TImportStep = (typeof IMPORT_STEPS)[number]['key']

const SKIPPED_TEXTS: Partial<Record<TImportStep, string>> = {
  registrations: 'nada a cadastrar',
  punches: 'nada a conferir'
}

export const StepsNav = ({
  current,
  skipped,
  disabled,
  onSelect
}: {
  current: TImportStep
  skipped: TImportStep[]
  disabled: boolean
  onSelect: (step: TImportStep) => void
}) => {
  const currentIndex = IMPORT_STEPS.findIndex(({ key }) => key === current)
  return (
    <nav aria-label="Etapas da importação">
      <ol className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        {IMPORT_STEPS.map(({ key, label }, index) => {
          const text = `${index + 1}. ${label}`
          const canGoBack = index < currentIndex && !skipped.includes(key)
          return (
            <li key={key} aria-current={key === current ? 'step' : undefined}>
              {canGoBack ? (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 font-normal text-muted-foreground underline pointer-coarse:h-auto"
                  disabled={disabled}
                  onClick={() => onSelect(key)}
                >
                  {text}
                </Button>
              ) : (
                <span
                  className={cn(
                    key === current ? 'font-medium' : 'text-muted-foreground'
                  )}
                >
                  {text}
                  {skipped.includes(key) &&
                    index < currentIndex &&
                    ` (${SKIPPED_TEXTS[key]})`}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
