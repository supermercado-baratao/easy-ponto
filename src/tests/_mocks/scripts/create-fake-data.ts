import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { faker } from '@faker-js/faker'
import ora from 'ora'
import { CPF } from 'validation-br/cpf'

import { PIS_LENGTH } from '@/constants/length'
import {
  controlIdApi,
  createApiInstance
} from '@/models/device/adapters/control-id/api'
import { mapControlIdUser } from '@/models/device/adapters/control-id/mappers'
import {
  parseAfd,
  parseAfdEmployeeRecords
} from '@/models/synchronization/_utils/afd'
import { execAsync } from '@/tests/_utils/exec-async'

process.loadEnvFile('.env.local')

const api = createApiInstance(process.env.DEVICE_IP as string)

const basePath = path.join(import.meta.dirname, '..')

const saveTextFile = async (name: string, data: string): Promise<void> => {
  await writeFile(`${basePath}/${name}.txt`, data)
}

const saveFile = async (file: string, data: any): Promise<void> => {
  await writeFile(`${basePath}/${file}`, data)
}

const spinner = ora('Acessando o relógio de ponto').start()

try {
  const session = await controlIdApi.login(api, {
    login: process.env.DEVICE_LOGIN as string,
    password: process.env.DEVICE_PASSWORD as string
  })

  const date = new Date()

  const day = 1
  const month = date.getMonth() - 1 // two months before
  const year = date.getFullYear()

  spinner.text = 'Buscando dados no relógio de ponto'

  const [deviceAfd, deviceUsers] = await Promise.all([
    controlIdApi.getAfd(api, {
      session,
      initialDate: {
        day,
        month,
        year: month === 1 ? year - 1 : year
      }
    }),
    controlIdApi.loadUsers(api, session)
  ])

  spinner.text = 'Gerando dados falsos'

  const fakePisByPis = new Map<string, string>()
  const fakePis = (pis: string): string => {
    const saved = fakePisByPis.get(pis)
    if (saved) return saved
    const fake = faker.string.numeric({ length: PIS_LENGTH })
    fakePisByPis.set(pis, fake)
    return fake
  }

  // The employee records of the former employees hold their PIS and name too, so every PIS of the
  // file is replaced, not only the ones of the device users (#30)
  const afd = deviceAfd
    .split('\n')
    .flatMap((line) => {
      if (line.length === 39) {
        return `${line.slice(0, 22)}${fakePis(line.slice(22, 34))}${line.slice(34)}`
      }
      if (parseAfdEmployeeRecords(line).length === 0) return []
      const fakeName = faker.person.fullName().slice(0, 52).padEnd(52)
      const fakeResponsible = faker.string.numeric({ length: 11 })
      return `${line.slice(0, 23)}${fakePis(line.slice(23, 35))}${fakeName}${line.slice(87, 91)}${fakeResponsible}${line.slice(102)}`
    })
    .join('\n')

  // The mocks hold the normalized users, as every device adapter returns them
  const users = deviceUsers
    .map((user) => mapControlIdUser(user))
    .map((user) => {
      const fakeCode = faker.string.numeric({ length: 5 })
      return {
        ...user,
        pis: user.pis && fakePis(user.pis),
        cpf: user.cpf ? CPF.fake().value : null,
        name: faker.person.fullName(),
        code: fakeCode,
        registration: fakeCode,
        rfid: fakeCode,
        bars: fakeCode,
        password: ''
      }
    })

  const parsedAfd = parseAfd(afd).filter((record) =>
    users.some((user) => user.pis === record.pis)
  )

  spinner.text = 'Salvando dados'

  await saveTextFile('afd', afd)
  await saveFile(
    'device-users.ts',
    `
    import type { TDeviceUser } from '@/models/device/types'

    export const deviceUsers: TDeviceUser[] = ${JSON.stringify(users, null, 2)}
  `
  )
  await saveFile(
    'parsed-afd.ts',
    `
    import { TParsedAfdRecord } from '@/models/synchronization/types'

    export const parsedAfd: TParsedAfdRecord[] = ${JSON.stringify(parsedAfd, null, 2)}
  `
  )

  spinner.text = 'Formatando arquivos'

  await execAsync('pnpm exec eslint --fix src/tests/_mocks')
  await execAsync('pnpm prettier:fix src/tests/_mocks')

  spinner.succeed('Dados gerados com sucesso')
} catch (error) {
  spinner.fail('Erro ao gerar dados')
  console.error(error)
}
