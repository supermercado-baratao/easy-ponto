import type { DeviceCredentials } from '@/infra/database/types'

import type { DEVICE_MODELS } from './utils'

export type TDeviceModel = (typeof DEVICE_MODELS)[number]

export type TDeviceCompany = {
  name: string
  address: string
  cpf: string
  tipoDoc: number
  cpfCnpj: string
  cei: string
}

export type TDeviceUser = {
  name: string
  pis: string
  cpf: string | null
  code: string
  registration: string
  rfid: string
  bars: string
  password: string
  templatesCount: number
}

export type TAfdQuery = {
  initialDate?: { day: number; month: number; year: number }
  initialNsr?: number
}

// What Easy Ponto sends to register or change an employee on the device (#231). The PIS identifies them,
// like the AFD and the users the device returns
export type TDeviceUserInput = {
  name: string
  pis: string
  registration: string
}

// The wall clock of the store, which the device keeps without a time zone
export type TDeviceDatetime = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

// The documents come with every digit (the PIS with the 12 of the AFD), whatever the device returns.
// The AFD is the file of Portaria 671, which every time clock (REP) exports, so its parsing is shared.
// The serial number is the manufacturing number of the REP, with the 17 digits the AEJ reserves for it
export type TDeviceAdapter = {
  loadCompany: () => Promise<TDeviceCompany>
  loadUsers: () => Promise<TDeviceUser[]>
  loadAfd: (query: TAfdQuery) => Promise<string>
  loadSerialNumber: () => Promise<string>
  saveUser: (user: TDeviceUserInput) => Promise<void>
  removeUser: (pis: string) => Promise<void>
  saveCompany: (company: TDeviceCompany) => Promise<void>
  setDatetime: (datetime: TDeviceDatetime) => Promise<void>
}

// What an adapter needs to reach the device: the agent at the store gets only this from the app (#196)
export type TDeviceConnection = Pick<
  DeviceCredentials,
  'model' | 'ip' | 'login' | 'password'
>

// The server keeps the session of the device in the database and the agent at the store in memory,
// since the agent has no access to the database (#196)
export type TDeviceSessionStore = {
  load: () => Promise<string | null>
  save: (token: string) => Promise<void>
}
