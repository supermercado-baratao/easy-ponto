import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'

export const SubmitButton = ({ pending }: { pending: boolean }) => (
  <Button
    type="submit"
    form="company-form"
    disabled={pending}
    focusableWhenDisabled
  >
    <PendingContent pending={pending}>Salvar dados</PendingContent>
  </Button>
)
