import { Header } from '@/app/components/blocks/header'
import { SettingsPage } from '@/app/components/ui/custom/settings'
import { hasCreateParameter } from '@/app/utils/create-link'

import { SETTINGS_PARENT } from '../_components/utils'
import { DeviceSwapAlert } from './_components/synchronization/device-swap-alert'
import {
  AgentSection,
  AgentStatus,
  DevicesSection,
  HistorySection,
  MaintenanceSection
} from './_components/synchronization/synchronization-sections'
import { getDeviceSettingsData } from './data'

const DeviceSettings = async ({
  searchParams
}: PageProps<'/configuracoes/relogio'>) => {
  const [parameters, data] = await Promise.all([
    searchParams,
    getDeviceSettingsData()
  ])
  const { devices, states, token, history } = data
  const pendingSwaps = devices.filter(
    ({ pendingSerialNumber }) => pendingSerialNumber
  )
  return (
    <>
      <Header title="Relógio de ponto" parent={SETTINGS_PARENT} />
      <SettingsPage
        title="Relógio de ponto"
        description="Como o Easy Ponto chega aos relógios da empresa e o que leu deles por último."
      >
        {(pendingSwaps.length > 0 || states.length > 0) && (
          <div className="-mt-6 flex flex-col gap-4">
            {pendingSwaps.map((device) => (
              <DeviceSwapAlert
                key={device.id}
                device={device}
                usersWithoutCpf={data.usersWithoutCpf}
              />
            ))}
            {states.length > 0 && (
              <AgentStatus
                devices={states}
                nextRun={data.nextRun}
                lastContactAt={token?.lastUsedAt ?? null}
              />
            )}
          </div>
        )}
        <DevicesSection
          devices={devices}
          states={states}
          openCreate={hasCreateParameter(parameters)}
        />
        {devices.length > 0 && (
          <>
            <AgentSection token={token} />
            {(token || states.length > 0) && (
              <MaintenanceSection
                token={token}
                devices={states.map(({ status: { device } }) => ({
                  id: device.id,
                  name: device.name
                }))}
                datetimeCommands={data.datetimeCommands}
              />
            )}
            <HistorySection history={history} devices={devices} />
          </>
        )}
      </SettingsPage>
    </>
  )
}

export default DeviceSettings
