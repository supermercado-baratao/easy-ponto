import { Header } from '@/app/components/blocks/header'

import { getDashboardData } from './data'

const Dashboard = async () => {
  await getDashboardData()
  return (
    <>
      <Header title="Dashboard" />
    </>
  )
}

export default Dashboard
