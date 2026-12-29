import { Select } from '@/app/components/ui/custom/form'

import type { TDeviceOption } from './types'

// No value is every device. A company with a single one has nothing to choose
export const DeviceSelect = ({
  id,
  devices,
  allLabel = 'Todos os relógios ativos',
  label = 'Relógio',
  layout,
  onValueChange
}: {
  id: string
  devices: TDeviceOption[]
  allLabel?: string
  label?: string
  layout?: 'row' | 'stacked'
  onValueChange?: (deviceId: string) => void
}) =>
  devices.length > 1 ? (
    <Select
      id={id}
      name={onValueChange ? undefined : 'deviceId'}
      label={label}
      placeholder={label}
      defaultValue={null}
      layout={layout}
      onValueChange={(value) => onValueChange?.(value === null ? '' : value)}
      options={[
        { value: null, label: allLabel },
        ...devices.map(({ id, name }) => ({ value: id, label: name }))
      ]}
    />
  ) : null
