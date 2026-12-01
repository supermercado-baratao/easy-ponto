import { MainContent } from './_components/main-content'
import { getTimeSheetPageData } from './data'

const TimeSheet = async () => {
  const data = await getTimeSheetPageData()
  return <MainContent {...data} />
}

export default TimeSheet
