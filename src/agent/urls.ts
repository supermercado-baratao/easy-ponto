// A typo in one address would only show when the others fail, so any malformed address stops the agent (#308)
export const parseAppUrls = (value = ''): string[] => {
  const urls = value
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
  for (const url of urls) {
    if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) {
      throw new Error(
        `O endereço "${url}" de EASY_PONTO_URL é inválido. Use o endereço completo, como https://ponto.suaempresa.com.br, e separe os endereços por vírgula.`
      )
    }
  }
  return urls
}
