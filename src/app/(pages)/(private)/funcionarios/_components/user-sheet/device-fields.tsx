import { FormField } from '@/app/components/ui/custom/form'
import { DEVICE_USER_NAME_MAX_LENGTH } from '@/models/user/utils'

type TDeviceFieldName = 'name' | 'pis' | 'cpf' | 'registration'

// The fields the device keeps, shared by the registration and the edition of an employee (#231)
export const DeviceFields = ({
  id,
  values,
  errors,
  isNew = false
}: {
  id: string
  values: Partial<Record<TDeviceFieldName, string>>
  errors?: Partial<Record<TDeviceFieldName, string>>
  isNew?: boolean
}) => (
  <>
    <FormField
      id={`${id}-name`}
      name="name"
      label="Nome"
      autoComplete="off"
      maxLength={DEVICE_USER_NAME_MAX_LENGTH}
      defaultValue={values.name}
      error={errors?.name}
    />
    <FormField
      id={`${id}-pis`}
      name="pis"
      label="PIS"
      inputMode="numeric"
      autoComplete="off"
      description={
        isNew
          ? 'Preencha o PIS ou o CPF.'
          : 'Depois de preenchido, só muda antes da primeira batida e fora do relógio.'
      }
      defaultValue={values.pis}
      error={errors?.pis}
    />
    <FormField
      id={`${id}-cpf`}
      name="cpf"
      label="CPF"
      inputMode="numeric"
      autoComplete="off"
      description={
        isNew
          ? undefined
          : 'Dá acesso a Meu Ponto. Nos relógios que usam o CPF, só muda fora do relógio.'
      }
      defaultValue={values.cpf}
      error={errors?.cpf}
    />
    <FormField
      id={`${id}-registration`}
      name="registration"
      label="Matrícula no relógio"
      inputMode="numeric"
      autoComplete="off"
      defaultValue={values.registration}
      error={errors?.registration}
    />
  </>
)
