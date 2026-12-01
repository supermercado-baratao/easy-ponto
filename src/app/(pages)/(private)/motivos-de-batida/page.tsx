import { MainContent } from './_components/main-content'
import { getPunchReasonsPageData } from './data'

const PunchReasons = async () => {
  const data = await getPunchReasonsPageData()
  return <MainContent {...data} />
}

export default PunchReasons
