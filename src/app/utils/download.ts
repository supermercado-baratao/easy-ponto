export type TDownload = {
  fileName: string
  type: string
  content: Uint8Array
}

// A Server Action returns the file's bytes, since there is no public route to download it from
export const saveDownload = ({ fileName, type, content }: TDownload): void => {
  const url = URL.createObjectURL(new Blob([new Uint8Array(content)], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoking the URL in the same task cancels the download in some browsers (WebKit)
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
