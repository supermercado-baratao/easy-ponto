import type {
  TContractType,
  TUntrackedReason,
  TUserFilters
} from '@/models/user/utils'

export const CONTRACT_TYPE_LABELS: Record<TContractType, string> = {
  'full-time': 'Integral',
  'part-time': 'Tempo parcial',
  apprentice: 'Aprendiz',
  intern: 'Estagiário',
  untracked: 'Sem controle de jornada'
}

export const UNTRACKED_REASON_LABELS: Record<TUntrackedReason, string> = {
  external: 'Trabalho externo (art. 62, I)',
  management: 'Cargo de gestão (art. 62, II)',
  telework: 'Teletrabalho por produção ou tarefa (art. 62, III)'
}

export const CONTRACT_TYPE_PARAMS: Record<
  NonNullable<TUserFilters['contractType']>,
  string
> = {
  'full-time': 'integral',
  'part-time': 'tempo-parcial',
  apprentice: 'aprendiz',
  intern: 'estagiario',
  untracked: 'sem-controle'
}

export const getContractTypeFromParameter = (
  parameter?: string
): TUserFilters['contractType'] => {
  const entry = Object.entries(CONTRACT_TYPE_PARAMS).find(
    ([, value]) => value === parameter
  )
  return entry?.[0] as TUserFilters['contractType']
}

// The documents name the inciso of an employee outside the journey control (CLT art. 62)
export const getContractTypeLabel = ({
  contractType,
  untrackedReason
}: {
  contractType: string
  untrackedReason: string | null
}): string => {
  const label =
    CONTRACT_TYPE_LABELS[contractType as TContractType] ?? contractType
  const reason = untrackedReason
    ? UNTRACKED_REASON_LABELS[untrackedReason as TUntrackedReason]
    : undefined
  return reason ? `${label} · ${reason}` : label
}
