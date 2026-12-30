// The changes stay in memory: restarting the clock brings the original data back
import { readFileSync } from 'node:fs'
import https from 'node:https'

import { read } from './company-data.mjs'

const [HOST, PORT] = ['0.0.0.0', 443]
const LOGIN = 'admin'
const PASSWORD = 'admin'
const SESSION = 'simulated-session'
const file = (name) =>
  readFileSync(new URL(`../../../.ux-review/${name}`, import.meta.url))

const [source] = read('companies')
let company = {
  name: source.name,
  address: source.address,
  cpf: Number(source.cpf),
  tipo_doc: 1,
  cpf_cnpj: source.cpf_cnpj,
  cei: Number(source.cei)
}
const employees = read('users').filter(({ cpf }) => cpf)
const users = new Map(
  employees
    .filter(({ status }) => status === 'registered')
    .map((user) => [
      Number(user.cpf),
      {
        name: user.name,
        cpf: Number(user.cpf),
        code: Number(user.code),
        templates_count: user.templates_count,
        password: '',
        admin: false,
        rfid: Number(user.rfid),
        bars: user.bars,
        registration: Number(user.registration)
      }
    ])
)
const names = new Map(employees.map((user) => [user.id, user]))
let nsr = 0
const toLine = (content) => ({
  nsr: ++nsr,
  text: `${String(nsr).padStart(9, '0')}${content}`
})
const records = [
  ...employees.map((user) => ({
    date: '2026-10-01',
    ...toLine(
      `52026-10-01T00:00:00-0300I0${user.cpf}${user.name.slice(0, 52).padEnd(52)}0000${'0'.repeat(11)}0000`
    )
  })),
  ...read('punch_records')
    .filter(({ origin, user_id }) => origin === 'device' && names.has(user_id))
    .map((punch) => ({
      date: punch.datetime.slice(0, 10),
      ...toLine(
        `3${(punch.afd_datetime ?? punch.datetime).slice(0, 16)}:00-03000${names.get(punch.user_id).cpf}0000`
      )
    }))
]

const save = ({ users: input = [] }) => {
  for (const user of input)
    users.set(user.cpf, {
      code: 0,
      templates_count: 0,
      password: '',
      admin: false,
      rfid: 0,
      bars: '',
      ...users.get(user.cpf),
      ...user
    })
  return {}
}
const routes = {
  count_users: () => ({ count: users.size }),
  load_users: ({ users_cpf: documents, limit = 100, offset = 0 }) => ({
    users: documents
      ? documents.flatMap((cpf) => users.get(cpf) ?? [])
      : users.values().drop(offset).take(limit).toArray()
  }),
  add_users: save,
  update_users: save,
  remove_users: ({ users: documents = [] }) => {
    for (const cpf of documents) users.delete(cpf)
    return {}
  },
  load_company: () => ({ company }),
  edit_company: (body) => {
    company = body.company
    return {}
  },
  get_about: () => ({
    mac: '00:00:00:00:00:00',
    nSerie: '00012345678901234',
    versionFW: 260,
    versionMRP: 1
  }),
  set_system_date_time: () => ({}),
  get_afd: ({ initial_date: date, initial_nsr: from = 1 }) => {
    const start = date
      ? `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`
      : ''
    return records
      .filter((record) => record.nsr >= from && record.date >= start)
      .map(({ text }) => `${text}\r\n`)
      .join('')
  }
}

https
  .createServer(
    { key: file('clock-key.pem'), cert: file('clock-cert.pem') },
    (request, response) => {
      const chunks = []
      request
        .on('data', (chunk) => {
          chunks.push(chunk)
        })
        .on('end', () => {
          const url = new URL(request.url, 'https://clock')
          const name = url.pathname.slice(1).replace('.fcgi', '')
          const text = Buffer.concat(chunks).toString()
          const body = text ? JSON.parse(text) : {}
          const send = (status, value) => {
            response.writeHead(status, {
              'content-type':
                typeof value === 'string' ? 'text/plain' : 'application/json'
            })
            response.end(
              typeof value === 'string' ? value : JSON.stringify(value)
            )
          }
          console.log(name)
          if (name === 'login')
            return body.login === LOGIN && body.password === PASSWORD
              ? send(200, { session: SESSION })
              : send(401, { error: 'Invalid login' })
          const hasSession = url.searchParams.get('session') === SESSION
          if (name === 'session_is_valid')
            return send(200, { session_is_valid: hasSession })
          if (!hasSession) return send(401, { error: 'Invalid session' })
          return Object.hasOwn(routes, name)
            ? send(200, routes[name](body))
            : send(404, { error: 'Not found' })
        })
    }
  )
  .listen(PORT, HOST, () =>
    console.log(
      `Relógio simulado em 127.0.0.1 (login ${LOGIN}, senha ${PASSWORD}): ${users.size} funcionários, ${records.length} registros`
    )
  )
process.on('SIGTERM', () => process.exit())
process.on('SIGINT', () => process.exit())
