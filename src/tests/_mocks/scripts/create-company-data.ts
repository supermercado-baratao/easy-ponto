import { existsSync, readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'

import { faker, fakerPT_BR } from '@faker-js/faker'
import pg from 'pg'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'

import { PIS_LENGTH, REP_SERIAL_NUMBER_LENGTH } from '@/constants/length'
import { dayjs } from '@/infra/dayjs'
import { getPlaceholderName } from '@/models/user/utils'
import {
  COMPANY_DATA_PATH,
  type TCompanyData
} from '@/tests/_utils/company-data'

const PERIOD = { initialDate: '2026-10-01', finalDate: '2026-12-27' }

const REMOTE_ENVIRONMENT_FILE = '.env.remote.local'

type TRow = Record<string, unknown>

type TTable = {
  // The rows of the period, for the tables that grow with the time
  where?: string
  orderBy?: string
  // Copied as they are: only dates, numbers, options and the names the company gives to its settings
  keep?: string[]
  // Names of another table, whose id is replaced by the one of the copy
  references?: Record<string, string>
  // Replaced by `anonymize`, or by null without one
  replace?: string[]
  anonymize?: (row: TRow) => TRow
}

const digits = (length: number): string =>
  faker.string.numeric({ length, allowLeadingZeros: false })

const uniqueDigits = (() => {
  const used = new Set<string>()
  return (length: number): string => {
    let value = digits(length)
    while (used.has(value)) value = digits(length)
    used.add(value)
    return value
  }
})()

// An empty field stays empty, since the pages treat it apart
const replaceFilled = (value: unknown, create: () => string): unknown =>
  [null, '', '0'].includes(value as string | null) ? value : create()

const anonymizeUser = (row: TRow): TRow => {
  const pis = row.pis ? uniqueDigits(PIS_LENGTH) : null
  const cpf = row.cpf ? CPF.fake().value : null
  // The dates before the period only count for the vacations, and moving both keeps their order
  const offset = faker.number.int({ min: -45, max: 45 })
  const moveDate = (value: unknown, format?: string): unknown => {
    if (!value || String(value).slice(0, 10) >= PERIOD.initialDate) return value
    const moved = dayjs(String(value)).add(offset, 'day')
    const limit = dayjs(PERIOD.initialDate).subtract(1, 'day')
    return (moved.isAfter(limit) ? limit : moved).format(format)
  }
  const original = { pis: row.pis, cpf: row.cpf } as {
    pis: string | null
    cpf: string | null
  }
  return {
    pis,
    cpf,
    // The placeholder of an employee without a name holds their document
    name:
      row.name === getPlaceholderName(original)
        ? getPlaceholderName({ pis, cpf })
        : fakerPT_BR.person.fullName({
            sex: row.sex === 'female' ? 'female' : 'male'
          }),
    code: replaceFilled(row.code, () => uniqueDigits(5)),
    registration: replaceFilled(row.registration, () => uniqueDigits(5)),
    payroll_number: replaceFilled(row.payroll_number, () => uniqueDigits(4)),
    rfid: replaceFilled(row.rfid, () => uniqueDigits(6)),
    bars: replaceFilled(row.bars, () => uniqueDigits(6)),
    password: '',
    templates_count: row.templates_count ? 1 : 0,
    birth_date:
      row.birth_date &&
      dayjs(faker.date.birthdate({ mode: 'age', min: 19, max: 60 })).format(
        'YYYY-MM-DD'
      ),
    admission_date: moveDate(row.admission_date),
    dismissal_date: moveDate(row.dismissal_date, 'YYYY-MM-DD'),
    position: row.position
  }
}

const TABLES: Record<string, TTable> = {
  companies: {
    keep: ['tipo_doc'],
    replace: [
      'name',
      'slug',
      'logo',
      'metadata',
      'address',
      'cpf',
      'cpf_cnpj',
      'cei',
      'registration'
    ],
    anonymize: () => ({
      name: 'Supermercado Exemplo',
      slug: 'supermercado-exemplo',
      address: 'Rua das Flores, 100',
      cpf: CPF.fake().value,
      cpf_cnpj: CNPJ.fake().value,
      cei: digits(12),
      registration: digits(12)
    })
  },
  devices: {
    keep: ['model', 'identifier', 'activated_at', 'replaced_at'],
    references: { company_id: 'companies' },
    replace: [
      'name',
      'ip',
      'login',
      'password',
      'session_token',
      'sync_start_date',
      'serial_number',
      'pending_serial_number',
      'last_nsr',
      'last_record_hash',
      'device_company'
    ],
    anonymize: (row) => ({
      name: row.replaced_at ? 'Relógio antigo' : 'Relógio de ponto',
      serial_number: uniqueDigits(REP_SERIAL_NUMBER_LENGTH)
    })
  },
  users: {
    // Without an order of their own, so the position in the file says nothing about who they are
    orderBy: 'random()',
    keep: [
      'status',
      'sex',
      'department',
      'contract_type',
      'contract_variant',
      'contract_weekly_minutes',
      'untracked_reason',
      'dismissal_reason',
      'payroll_position_active',
      'paid_break_exempt'
    ],
    references: { companyId: 'companies' },
    replace: [
      'name',
      'pis',
      'cpf',
      'code',
      'registration',
      'payroll_number',
      'rfid',
      'bars',
      'password',
      'templates_count',
      'birth_date',
      'admission_date',
      'dismissal_date',
      'position',
      'auth_user_id'
    ],
    anonymize: anonymizeUser
  },
  device_users: { references: { device_id: 'devices', user_id: 'users' } },
  journey_rules: {
    keep: [
      'punch_tolerance',
      'daily_tolerance',
      'max_lunch',
      'max_continuous_work',
      'min_break',
      'min_rest_between_journeys',
      'max_daily_overtime',
      'max_break_shift',
      'max_paid_break',
      'extra_minutes_limit',
      'extra_minutes_min_days'
    ],
    references: { company_id: 'companies' }
  },
  journey_regime_versions: {
    orderBy: 'start_date',
    keep: [
      'start_date',
      'daily_limit',
      'weekly_limit',
      'weekly_limit_mode',
      'weekly_rests',
      'weekly_rest_mode',
      'sunday_rest_interval',
      'women_sunday_rest_interval',
      'overtime_destination',
      'overtime_policies',
      'bank_basis',
      'bank_deadline_mode',
      'bank_deadline_months',
      'bank_deadline_days',
      'bank_ceiling',
      'bank_floor',
      'absence_treatment',
      'absence_fallback',
      'holiday_schedule',
      'holiday_treatment',
      'holiday_rest_mode',
      'holiday_rest_minutes',
      'holiday_limit',
      'termination_negative_balances',
      'night_work',
      'night_start',
      'night_end',
      'night_reduced_hour',
      'night_percentage',
      'night_extension',
      'part_time_overtime_destination',
      'exception_basis',
      'paid_break_max',
      'weekly_rest_loss'
    ],
    references: { company_id: 'companies' }
  },
  overtime_bands: {
    keep: ['day_kind', 'up_to', 'percentage'],
    references: { company_id: 'companies' }
  },
  holidays: {
    orderBy: 'date, name',
    keep: [
      'date',
      'scope',
      'recurrence',
      'easter_offset',
      'first_year',
      'last_year',
      'optional',
      'schedule',
      'opens_at',
      'closes_at'
    ],
    references: { company_id: 'companies' },
    replace: ['name'],
    // The local holidays would name the city
    anonymize: (row) => ({
      name: row.scope === 'municipal' ? 'Feriado municipal' : row.name
    })
  },
  shift_patterns: {
    orderBy: 'name',
    keep: [
      'name',
      'kind',
      'monthly_compensation',
      'compensated_holidays',
      'end_date',
      'daily_limit'
    ],
    references: { company_id: 'companies' }
  },
  shift_pattern_versions: {
    keep: [
      'start_date',
      'cycle_length',
      'pre_assigned_break',
      'rotation_stages'
    ],
    references: { shift_pattern_id: 'shift_patterns' }
  },
  shift_pattern_version_days: {
    orderBy: 'version_id, cycle_day',
    keep: [
      'cycle_day',
      'entry_1',
      'exit_1',
      'entry_2',
      'exit_2',
      'entry_3',
      'exit_3',
      'normal_minutes'
    ],
    references: { version_id: 'shift_pattern_versions' }
  },
  shift_pattern_periods: {
    orderBy: 'version_id, position',
    keep: ['position', 'start_day', 'end_day'],
    references: { version_id: 'shift_pattern_versions' }
  },
  shift_pattern_period_months: {
    keep: ['month', 'start_date', 'end_date'],
    references: { period_id: 'shift_pattern_periods' }
  },
  shift_pattern_variant_days: {
    orderBy: 'version_id, period, stage, cycle_day',
    keep: [
      'period',
      'stage',
      'cycle_day',
      'entry_1',
      'exit_1',
      'entry_2',
      'exit_2',
      'entry_3',
      'exit_3',
      'normal_minutes'
    ],
    references: { version_id: 'shift_pattern_versions' }
  },
  shift_assignments: {
    where: `end_date IS NULL OR end_date >= '${PERIOD.initialDate}'`,
    orderBy: 'start_date',
    keep: [
      'start_date',
      'end_date',
      'cycle_start_day',
      'days_off',
      'rotation_stage'
    ],
    references: { user_id: 'users', shift_pattern_id: 'shift_patterns' }
  },
  shift_assignment_stages: {
    where: `assignment_id IN (SELECT id FROM shift_assignments WHERE end_date IS NULL OR end_date >= '${PERIOD.initialDate}')`,
    keep: ['month', 'stage'],
    references: { assignment_id: 'shift_assignments' }
  },
  shift_adjustments: {
    where: `date >= '${PERIOD.initialDate}'`,
    orderBy: 'date',
    keep: [
      'date',
      'kind',
      'entry_1',
      'exit_1',
      'entry_2',
      'exit_2',
      'entry_3',
      'exit_3',
      'origin',
      'linked_date'
    ],
    references: { user_id: 'users', shift_assignment_id: 'shift_assignments' },
    replace: ['employee_request_id']
  },
  justification_types: {
    orderBy: 'name',
    keep: [
      'name',
      'description',
      'effect',
      'vacation_effect',
      'counts_as_absence',
      'requestable'
    ],
    references: { company_id: 'companies' }
  },
  justification_code_mappings: {
    keep: ['format', 'code'],
    references: { company_id: 'companies', type_id: 'justification_types' }
  },
  justifications: {
    where: `end_date >= '${PERIOD.initialDate}'`,
    orderBy: 'start_date',
    keep: ['start_date', 'end_date', 'start_time', 'end_time'],
    references: { user_id: 'users', type_id: 'justification_types' },
    replace: ['note']
  },
  punch_reasons: {
    orderBy: 'name',
    keep: ['name', 'description', 'inclusion', 'disregard'],
    references: { company_id: 'companies' }
  },
  punch_reason_mappings: {
    keep: ['format', 'treatment', 'motive'],
    references: { company_id: 'companies', reason_id: 'punch_reasons' }
  },
  hours_bank_adjustments: {
    where: `date >= '${PERIOD.initialDate}'`,
    orderBy: 'date',
    keep: ['date', 'minutes'],
    references: { user_id: 'users' },
    replace: ['reason'],
    anonymize: () => ({ reason: 'Acerto do saldo anterior' })
  },
  hours_bank_closings: {
    orderBy: 'start_date',
    keep: ['start_date', 'end_date', 'initial'],
    references: { company_id: 'companies' }
  },
  hours_bank_balances: {
    keep: [
      'previous_balance',
      'absence',
      'lateness',
      'early_leave',
      'compensation',
      'overtime',
      'adjustment',
      'banked',
      'expired',
      'over_ceiling',
      'under_floor',
      'paid',
      'payable',
      'lots',
      'salary_absence',
      'salary_absence_days',
      'lost_weekly_rests',
      'lost_holidays',
      'holiday_rest',
      'suppressed_break',
      'suppressed_rest',
      'on_call',
      'standby',
      'night',
      'months',
      'balance',
      'termination_end_date'
    ],
    references: { closing_id: 'hours_bank_closings', user_id: 'users' }
  },
  rest_rules: {
    keep: [
      'name',
      'window_start_day',
      'window_end_day',
      'distances',
      'blocked_weekdays',
      'kept_weekdays',
      'target_choice',
      'holiday_rest'
    ],
    references: { company_id: 'companies' }
  },
  rest_rule_shift_patterns: {
    references: {
      rest_rule_id: 'rest_rules',
      shift_pattern_id: 'shift_patterns'
    }
  },
  rest_rule_excluded_users: {
    references: { rest_rule_id: 'rest_rules', user_id: 'users' }
  },
  rest_rule_constraints: {
    keep: ['constraint', 'level', 'position'],
    references: { rest_rule_id: 'rest_rules' }
  },
  rest_restrictions: {
    keep: ['kind', 'level', 'max_off', 'weekdays'],
    references: { company_id: 'companies', user_id: 'users' },
    replace: ['user_group_id']
  },
  rest_restriction_users: {
    references: { restriction_id: 'rest_restrictions', user_id: 'users' }
  },
  punch_records: {
    where: `datetime >= '${PERIOD.initialDate}' AND datetime < '${PERIOD.finalDate}'::date + 1`,
    orderBy: 'datetime',
    keep: [
      'datetime',
      'afd_datetime',
      'registration_type',
      'origin',
      'reason',
      'disregarded_at',
      'disregard_reason'
    ],
    references: {
      user_id: 'users',
      device_id: 'devices',
      company_id: 'companies'
    },
    // The check digit is calculated from the document of the employee
    replace: ['pis', 'nsr', 'hexadecimal_check_digit']
  },
  punch_record_events: {
    where: `punch_record_id IN (SELECT id FROM punch_records WHERE datetime >= '${PERIOD.initialDate}' AND datetime < '${PERIOD.finalDate}'::date + 1)`,
    orderBy: 'created_at',
    keep: [
      'action',
      'source',
      'datetime',
      'previous_datetime',
      'reason',
      'previous_reason'
    ],
    references: {
      punch_record_id: 'punch_records',
      user_id: 'users',
      company_id: 'companies'
    },
    replace: ['actor_id', 'actor_name', 'pis'],
    anonymize: () => ({ actor_name: 'Admin de Teste' })
  }
}

// Accounts, credentials, logs and what only makes sense with them
const EXCLUDED_TABLES = new Set([
  'audit_events',
  'auth_accounts',
  'auth_sessions',
  'auth_users',
  'auth_verifications',
  'device_commands',
  'invitations',
  'members',
  'pending_item_dismissals',
  'record_discards',
  'signing_certificates',
  'synchronization_tokens',
  'synchronizations'
])

// Without rows when the copy was written, so nobody classified their columns
const UNCLASSIFIED_TABLES = new Set([
  'collective_vacation_users',
  'collective_vacations',
  'employee_requests',
  'exception_absences',
  'hours_bank_payments',
  'hours_bank_terminations',
  'job_functions',
  'nursing_break_periods',
  'payroll_event_codes',
  'salary_absences',
  'schedule_acceptances',
  'standby_periods',
  'time_sheet_signature_requests',
  'time_sheet_signatures',
  'ungranted_breaks',
  'user_employments',
  'user_group_members',
  'user_groups',
  'user_job_functions',
  'vacation_periods',
  'vacation_sales'
])

const checkClassification = async (client: pg.Client): Promise<void> => {
  const { rows } = await client.query<{ table: string; columns: string[] }>(`
    SELECT table_name AS "table", array_agg(column_name::text) AS columns
    FROM information_schema.columns
    WHERE table_schema = 'public'
    GROUP BY table_name
  `)
  const problems: string[] = []
  for (const { table, columns } of rows) {
    if (EXCLUDED_TABLES.has(table)) continue
    if (UNCLASSIFIED_TABLES.has(table)) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM ${pg.escapeIdentifier(table)} LIMIT 1`
      )
      if (rowCount) problems.push(`${table} has rows and isn't classified`)
      continue
    }
    const definition = TABLES[table]
    if (!definition) {
      problems.push(`${table} isn't classified`)
      continue
    }
    const classified = new Set([
      'id',
      'created_at',
      'updated_at',
      ...(definition.keep ?? []),
      ...Object.keys(definition.references ?? {}),
      ...(definition.replace ?? [])
    ])
    problems.push(
      ...columns
        .filter((column) => !classified.has(column))
        .map((column) => `${table}.${column} isn't classified`)
    )
  }
  if (problems.length > 0) throw new Error(problems.join('\n'))
}

const readTables = async (
  client: pg.Client
): Promise<Record<string, TRow[]>> => {
  const tables: Record<string, TRow[]> = {}
  for (const [table, { where, orderBy = 'created_at' }] of Object.entries(
    TABLES
  )) {
    const { rows } = await client.query<{ row: TRow }>(
      `SELECT to_jsonb(copied_row) AS row
      FROM ${pg.escapeIdentifier(table)} AS copied_row
      ${where ? `WHERE ${where}` : ''}
      ORDER BY ${orderBy}, id`
    )
    tables[table] = rows.map(({ row }) => row)
  }
  return tables
}

// Values that identify someone, searched in the copy before it is saved
const readPrivateValues = async (client: pg.Client): Promise<string[]> => {
  const { rows } = await client.query<{ value: string | null }>(`
    SELECT unnest(ARRAY[id, name, pis, cpf]) AS value FROM users
    UNION SELECT unnest(ARRAY[id, name, email]) FROM auth_users
    UNION SELECT unnest(ARRAY[id, name, address, cpf, cpf_cnpj, cei, registration]) FROM companies
    UNION SELECT unnest(ARRAY[id, serial_number, ip, session_token, last_record_hash]) FROM devices
    UNION SELECT unnest(ARRAY[holder_name, holder_document, email]) FROM signing_certificates
  `)
  return rows.flatMap(({ value }) =>
    value && value.trim().length >= 6 && !/^0+$/.test(value)
      ? [value.trim()]
      : []
  )
}

// The absences for a health reason are never copied, and an employee away for the whole period leaves with
// theirs, or the gap would tell it. Invented ones, on other days and employees, take their place
const HEALTH_TYPES = [
  { name: 'Atestado médico', count: 7 },
  { name: 'Declaração de comparecimento', count: 2 }
]
const COPIED_TYPES = new Set([
  'Abono',
  'Compensação',
  'Falta Justificada',
  'Férias'
])

const removeOrphans = (tables: Record<string, TRow[]>): void => {
  // In the order of the foreign keys, so a removed row takes the ones that depend on it
  for (const [table, { references = {} }] of Object.entries(TABLES)) {
    for (const [column, target] of Object.entries(references)) {
      const ids = new Set(tables[target].map(({ id }) => id))
      tables[table] = tables[table].filter(
        (row) => row[column] === null || ids.has(row[column])
      )
    }
  }
}

const replaceHealthRecords = (tables: Record<string, TRow[]>): void => {
  const typeNames = new Map(
    tables.justification_types.map(({ id, name }) => [id, name as string])
  )
  const findTypeId = (name: string): unknown => {
    const type = tables.justification_types.find((row) => row.name === name)
    if (!type) throw new Error(`The justification type ${name} doesn't exist`)
    return type.id
  }
  const isCopied = ({ type_id }: TRow): boolean =>
    COPIED_TYPES.has(typeNames.get(type_id)!)
  const keptOut = new Set(
    tables.justifications
      .filter((row) => !isCopied(row))
      .map(({ user_id }) => user_id)
  )
  const present = new Set(tables.punch_records.map(({ user_id }) => user_id))
  tables.justifications = tables.justifications.filter((row) => isCopied(row))
  tables.users = tables.users.filter(
    ({ id }) => !keptOut.has(id) || present.has(id)
  )
  removeOrphans(tables)

  const treated = new Set(
    tables.punch_records
      .filter(
        ({ origin, disregarded_at }) => origin !== 'device' || disregarded_at
      )
      .map(
        ({ user_id, datetime }) => `${user_id} ${String(datetime).slice(0, 10)}`
      )
  )
  const days = new Map<string, { userId: unknown; date: string }>()
  for (const { user_id: userId, datetime } of tables.punch_records) {
    const date = String(datetime).slice(0, 10)
    const key = `${userId} ${date}`
    if (!keptOut.has(userId) && !treated.has(key))
      days.set(key, { userId, date })
  }
  const isJustified = (userId: unknown, date: string): boolean =>
    tables.justifications.some(
      (row) =>
        row.user_id === userId &&
        String(row.start_date) <= date &&
        String(row.end_date) >= date
    )
  const absences = faker.helpers
    .shuffle(days.values().toArray())
    .filter(({ userId, date }) => !isJustified(userId, date))

  const usedUsers = new Set<unknown>()
  for (const { name, count } of HEALTH_TYPES) {
    const typeId = findTypeId(name)
    for (let index = 0; index < count; index++) {
      const absence = absences.find(({ userId }) => !usedUsers.has(userId))
      if (!absence) throw new Error('No day left for an invented absence')
      const { userId, date } = absence
      usedUsers.add(userId)
      tables.punch_records = tables.punch_records.filter(
        (row) =>
          row.user_id !== userId || String(row.datetime).slice(0, 10) !== date
      )
      tables.justifications.push({
        id: faker.string.uuid(),
        user_id: userId,
        type_id: typeId,
        start_date: date,
        end_date: date,
        start_time: null,
        end_time: null
      })
    }
  }
  tables.justifications.sort((a, b) =>
    String(a.start_date).localeCompare(String(b.start_date))
  )
}

// A position held by one person would tell who they are
const shufflePositions = (users: TRow[]): void => {
  const withPosition = users.filter(({ position }) => position)
  const positions = faker.helpers.shuffle(
    withPosition.map(({ position }) => position)
  )
  for (const [index, user] of withPosition.entries()) {
    user.position = positions[index]
  }
}

// The schemas only take a UUID v4, and a sequential one keeps the file small once compressed
const createId = (table: number, row: number): string =>
  `${String(table).padStart(8, '0')}-0000-4000-8000-${String(row).padStart(12, '0')}`

const anonymize = (tables: Record<string, TRow[]>): TCompanyData => {
  replaceHealthRecords(tables)
  shufflePositions(tables.users)

  removeOrphans(tables)

  const nsrByDevice = new Map<unknown, number>()
  const ids = new Map<string, string>()
  for (const [tableIndex, [table, rows]] of Object.entries(tables).entries()) {
    for (const [index, { id }] of rows.entries()) {
      ids.set(`${table} ${id}`, createId(tableIndex + 1, index + 1))
    }
  }

  return Object.fromEntries(
    Object.entries(TABLES).map(([table, definition]) => {
      const { keep = [], references = {}, replace = [] } = definition
      const columns = ['id', ...Object.keys(references), ...keep, ...replace]
      const rows = tables[table].map((row) => {
        const replaced = definition.anonymize?.(row) ?? {}
        if (table === 'punch_records' && row.nsr !== null) {
          const nsr = (nsrByDevice.get(row.device_id) ?? 0) + 1
          nsrByDevice.set(row.device_id, nsr)
          replaced.nsr = nsr
        }
        return columns.map((column) => {
          if (column === 'id') return ids.get(`${table} ${row.id}`)
          if (Object.hasOwn(references, column)) {
            if (row[column] === null) return null
            const id = ids.get(`${references[column]} ${row[column]}`)
            if (!id)
              throw new Error(`${table}.${column} points outside the copy`)
            return id
          }
          return keep.includes(column)
            ? row[column]
            : (replaced[column] ?? null)
        })
      })
      return [table, { columns, rows }]
    })
  )
}

const checkPrivateValues = (content: string, values: string[]): void => {
  const text = content.toLowerCase()
  const count = values.filter((value) =>
    text.includes(value.toLowerCase())
  ).length
  // The values stay out of the message, which may end up in a log
  if (count > 0) throw new Error(`${count} original values found in the copy`)
}

// One row per line, so a new copy is readable in a diff
const serialize = (data: TCompanyData): string => {
  const tables = Object.entries(data).map(([table, { columns, rows }]) => {
    const lines = rows.map((row) => `    ${JSON.stringify(row)}`).join(',\n')
    return `  ${JSON.stringify(table)}: {"columns": ${JSON.stringify(columns)}, "rows": [\n${lines}\n  ]}`
  })
  return `{\n${tables.join(',\n')}\n}\n`
}

const readConnectionString = (): string => {
  if (!existsSync(REMOTE_ENVIRONMENT_FILE)) {
    throw new Error(`${REMOTE_ENVIRONMENT_FILE} not found: see AGENTS.md`)
  }
  const { DATABASE_URL, DATABASE_URL_READONLY = DATABASE_URL } = parseEnv(
    readFileSync(REMOTE_ENVIRONMENT_FILE, 'utf8')
  )
  const url = DATABASE_URL_READONLY
  if (!url) throw new Error(`${REMOTE_ENVIRONMENT_FILE} needs a database URL`)
  return url
}

const client = new pg.Client({
  connectionString: readConnectionString(),
  connectionTimeoutMillis: 15_000
})
await client.connect()
try {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  await client.query("SET LOCAL TIME ZONE 'UTC'")
  await checkClassification(client)
  const tables = await readTables(client)
  if (tables.companies.length !== 1) {
    throw new Error('The copy only supports a database with one company')
  }
  const privateValues = await readPrivateValues(client)
  const data = anonymize(tables)
  const content = serialize(data)
  checkPrivateValues(content, privateValues)
  await writeFile(COMPANY_DATA_PATH, content)
  for (const [table, { rows }] of Object.entries(data)) {
    if (rows.length > 0) console.log(`${table}: ${rows.length}`)
  }
} finally {
  await client.query('ROLLBACK')
  await client.end()
}
