import { hasCreateParameter } from '@/app/utils/create-link'

import { MainContent } from './_components/main-content'
import { getUserGroupsPageData } from './data'

const UserGroups = async ({ searchParams }: PageProps<'/grupos'>) => {
  const data = await getUserGroupsPageData()
  return (
    <MainContent
      {...data}
      openCreate={hasCreateParameter(await searchParams)}
    />
  )
}

export default UserGroups
