export const REPOSITORY_URL =
  'https://github.com/supermercado-baratao/easy-ponto'

// On GitHub until the help page (#198) takes them in
const getGuideUrl = (file: string): string =>
  `${REPOSITORY_URL}/blob/main/guias/${file}.md`

export const GUIDE_URLS = {
  agent: getGuideUrl('agente-de-sincronizacao'),
  timeSheet: getGuideUrl('espelho-de-ponto-e-aej'),
  recordRetention: getGuideUrl('guarda-dos-registros'),
  overtimeBands: getGuideUrl('adicionais-de-hora-extra'),
  journeyRules: getGuideUrl('regras-da-jornada'),
  journeyRegime: getGuideUrl('regime-de-jornada')
} as const

export type TGuide = keyof typeof GUIDE_URLS
