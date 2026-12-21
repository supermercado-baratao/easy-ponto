// A page that receives this parameter opens its create form, so a link from a missing record lands on the form (#301)
export const CREATE_PARAMETER = 'cadastrar'

export const getCreateHref = (path: string): string =>
  `${path}?${CREATE_PARAMETER}`

export const hasCreateParameter = (
  searchParams: Record<string, string | string[] | undefined>
): boolean => searchParams[CREATE_PARAMETER] !== undefined
