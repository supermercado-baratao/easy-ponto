import { Header } from '@/app/components/blocks/header'
import { SettingsPage } from '@/app/components/ui/custom/settings'

import { SETTINGS_PARENT } from '../_components/utils'
import { DeviceForm } from './_components/device-form/device-form'
import { DeviceSwapAlert } from './_components/synchronization/device-swap-alert'
import {
  AgentSection,
  AgentStatus,
  DevicesSection,
  HistorySection
} from './_components/synchronization/synchronization-sections'
import { getDeviceSettingsData } from './data'

const DeviceSettings = async () => {
  const { deviceCredentials, synchronization } = await getDeviceSettingsData()
  const devices = synchronization?.devices
  const currentDevice = devices?.devices.find(
    ({ id }) => id === devices.currentDeviceId
  )
  return (
    <>
      <Header title="Relógio de ponto" parent={SETTINGS_PARENT} />
      <SettingsPage
        title="Relógio de ponto"
        description="Como o Easy Ponto chega ao relógio da loja e o que ele leu por último."
      >
        {synchronization && devices && (
          <div className="-mt-6 flex flex-col gap-4">
            {devices.pendingSerialNumber && (
              <DeviceSwapAlert
                currentSerialNumber={currentDevice?.serialNumber ?? null}
                pendingSerialNumber={devices.pendingSerialNumber}
                usersWithoutCpf={synchronization.usersWithoutCpf}
              />
            )}
            <AgentStatus
              state={synchronization.agentState}
              status={synchronization.status}
              nextRun={synchronization.nextRun}
              currentDevice={currentDevice}
              lastContactAt={synchronization.token?.lastUsedAt ?? null}
            />
          </div>
        )}
        <DeviceForm deviceCredentials={deviceCredentials} />
        {synchronization && devices && (
          <>
            <AgentSection
              token={synchronization.token}
              syncStartDate={synchronization.syncStartDate}
              hasSynchronized={(currentDevice?.lastNsr ?? null) !== null}
              datetimeCommand={synchronization.datetimeCommand}
            />
            <HistorySection
              history={synchronization.history}
              devices={devices.devices}
            />
            {devices.devices.length > 0 && (
              <DevicesSection
                devices={devices.devices}
                currentDeviceId={devices.currentDeviceId}
              />
            )}
          </>
        )}
      </SettingsPage>
    </>
  )
}

export default DeviceSettings
