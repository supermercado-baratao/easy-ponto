import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'

export const SubmitButton = ({ pending }: { pending: boolean }) => (
  <Button
    type="submit"
    form="company-form"
    disabled={pending}
    focusableWhenDisabled
  >
    {pending ? <Loader mode="inline" label="Salvar dados" /> : 'Salvar dados'}
  </Button>
)
