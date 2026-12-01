import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type {
  TSigningCertificateSaveData,
  TSigningCertificateSummary
} from '@/models/signing-certificate/types'

export type TSigningCertificateFormState = Omit<
  TState<TSigningCertificateSaveData, TSigningCertificateSummary>,
  'data'
> & {
  values?: Partial<Record<'email', string>>
}

export type TRemoveSigningCertificateState = TActionState<never>
