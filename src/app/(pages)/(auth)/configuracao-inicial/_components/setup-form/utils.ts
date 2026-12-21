import type { TActionError } from '@/entry/action'

const RETYPE_NOTICE =
  'Por segurança, o código de configuração e as senhas foram apagados: digite-os de novo.'

export const getErrorSummary = (
  state: TActionError & { errors?: object }
): { title: string; description: string } => {
  if (state.errors) {
    return {
      title: 'A conta não foi cadastrada',
      description: `Corrija os campos destacados. ${RETYPE_NOTICE}`
    }
  }
  if (state.message) {
    return {
      title: state.message.replace(/\.$/, ''),
      description: [state.action, RETYPE_NOTICE].filter(Boolean).join(' ')
    }
  }
  return {
    title: 'Um erro inesperado aconteceu',
    description: `A conta não foi cadastrada. Tente de novo. ${RETYPE_NOTICE}`
  }
}
