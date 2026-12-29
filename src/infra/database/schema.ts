import { randomUUID } from 'node:crypto'

import { sql } from 'drizzle-orm'
import {
  boolean,
  bytea,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  type PgTableExtraConfigValue,
  text,
  timestamp,
  unique,
  uniqueIndex
} from 'drizzle-orm/pg-core'

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID())

const datetime = (name: string) =>
  timestamp(name, { precision: 3, withTimezone: true })

const dateOnly = (name: string) => date(name, { mode: 'string' })

const timestamps = () => ({
  createdAt: datetime('created_at').notNull().defaultNow(),
  updatedAt: datetime('updated_at')
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date())
})

// The time clocks (REPs) of the company, each with its own connection (#346). The NSR restarts on each one, so
// the punches and the marker of the synchronization belong to the device, and a deactivated one keeps them for
// its AFD file (#208)
export const devices = pgTable(
  'devices',
  {
    id: id(),
    name: text('name').notNull().default('Relógio de ponto'),
    model: text('model').notNull(),
    // Empty only in a device replaced before #346, whose connection was overwritten by the one of the next
    ip: text('ip'),
    login: text('login'),
    password: text('password'),
    sessionToken: text('session_token'),
    // The first synchronization of the device reads the AFD from this date (#196)
    syncStartDate: dateOnly('sync_start_date'),
    // The manufacturing number of the REP, which the AEJ names (Portaria 671, Anexo VI, record 02), empty
    // until the agent reads it
    serialNumber: text('serial_number'),
    // The number of another device the agent found at this address, which waits for the editor to confirm the
    // swap (#208)
    pendingSerialNumber: text('pending_serial_number'),
    // The next synchronization reads the AFD from the last NSR received, of any record type, whose line is
    // kept as a hash to check the device didn't change (#196)
    lastNsr: integer('last_nsr'),
    lastRecordHash: text('last_record_hash'),
    // Which document the device identifies the employees by, which it says on each synchronization. A clock of
    // Portaria 671 may export the old layout too, with the CPF where the PIS was (#340)
    identifier: text('identifier').$type<'pis' | 'cpf'>(),
    // The server doesn't reach the device, so the company data comes with each synchronization (#196)
    deviceCompany: jsonb('device_company').$type<{
      name: string
      address: string
      cpf: string
      tipoDoc: number
      cpfCnpj: string
      cei: string
    }>(),
    // The overdue warning counts from it, so a reactivated device doesn't start late (#346)
    activatedAt: datetime('activated_at').notNull().defaultNow(),
    // The column keeps the name of when a device only left by being replaced (#208)
    deactivatedAt: datetime('replaced_at'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  // Typed, since `companies` still reaches this table through the old credentials
  (table): PgTableExtraConfigValue[] => [
    unique('devices_company_id_serial_number_key').on(
      table.companyId,
      table.serialNumber
    ),
    foreignKey({
      name: 'devices_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// No longer used: the connection moved to `devices` (#346). The previous version still reads this table, the
// sessions, `companies.device_credentials_id` and `users.on_device` during a deploy, so the next release drops them
export const devicesCredentials = pgTable(
  'devices_credentials',
  {
    id: id(),
    // Every device saved before the adapters is a Control iD iDClass (#96)
    model: text('model').notNull().default('control-id-idclass'),
    ip: text('ip').notNull(),
    login: text('login').notNull(),
    password: text('password').notNull(),
    // The first synchronization of each device reads the AFD from this date (#196)
    syncStartDate: dateOnly('sync_start_date'),
    // The device the credentials reach, and the serial number of another one the agent found there, which
    // waits for the editor to confirm the swap (#208)
    deviceId: text('device_id'),
    pendingSerialNumber: text('pending_serial_number'),
    // The server doesn't reach the device, so the company data comes with each synchronization (#196)
    deviceCompany: jsonb('device_company').$type<{
      name: string
      address: string
      cpf: string
      tipoDoc: number
      cpfCnpj: string
      cei: string
    }>(),
    ...timestamps()
  },
  (table) => [
    unique('devices_credentials_device_id_key').on(table.deviceId),
    foreignKey({
      name: 'devices_credentials_device_id_fkey',
      columns: [table.deviceId],
      foreignColumns: [devices.id]
    }).onDelete('set null')
  ]
)

// better-auth's organization table: the fields read from the device stay empty until the first
// synchronization, since the company is created before the device is set up
export const companies = pgTable(
  'companies',
  {
    id: id(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    logo: text('logo'),
    metadata: text('metadata'),
    address: text('address'),
    cpf: text('cpf'),
    tipoDoc: integer('tipo_doc'),
    cpfCnpj: text('cpf_cnpj'),
    cei: text('cei'),
    registration: text('registration'),
    deviceCredentialsId: text('device_credentials_id'),
    ...timestamps()
  },
  (table) => [
    unique('companies_slug_key').on(table.slug),
    unique('companies_cpf_cnpj_key').on(table.cpfCnpj),
    unique('companies_device_credentials_id_key').on(table.deviceCredentialsId),
    foreignKey({
      name: 'companies_device_credentials_id_fkey',
      columns: [table.deviceCredentialsId],
      foreignColumns: [devicesCredentials.id]
    }).onDelete('set null')
  ]
)

// One row per company, created with it from the CLT values of src/models/journey-rules/utils.ts (#105)
export const journeyRules = pgTable(
  'journey_rules',
  {
    id: id(),
    punchTolerance: integer('punch_tolerance').notNull(),
    dailyTolerance: integer('daily_tolerance').notNull(),
    maxLunch: integer('max_lunch').notNull(),
    // Unused since the daily limit of the regime replaced it (#334). The version before still reads it while
    // the migration runs, so only a later release drops the column
    maxDailyJourney: integer('max_daily_journey').notNull().default(480),
    maxContinuousWork: integer('max_continuous_work').notNull(),
    minBreak: integer('min_break').notNull().default(60),
    minRestBetweenJourneys: integer('min_rest_between_journeys')
      .notNull()
      .default(660),
    maxDailyOvertime: integer('max_daily_overtime').notNull().default(120),
    maxBreakShift: integer('max_break_shift').notNull().default(15),
    maxPaidBreak: integer('max_paid_break').notNull().default(20),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('journey_rules_company_id_key').on(table.companyId),
    foreignKey({
      name: 'journey_rules_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// The oldest version also covers the dates before it, so a company always has a regime in effect
export const journeyRegimeVersions = pgTable(
  'journey_regime_versions',
  {
    id: id(),
    startDate: dateOnly('start_date').notNull(),
    dailyLimit: integer('daily_limit').notNull(),
    weeklyLimit: integer('weekly_limit').notNull(),
    weeklyLimitMode: text('weekly_limit_mode').notNull(),
    weeklyRests: integer('weekly_rests').notNull(),
    weeklyRestMode: text('weekly_rest_mode').notNull().default('week'),
    sundayRestInterval: integer('sunday_rest_interval').notNull(),
    womenSundayRestInterval: integer('women_sunday_rest_interval').notNull(),
    overtimeDestination: text('overtime_destination').notNull().default('bank'),
    // A percentage without a policy goes to the bank 1 by 1, so a new overtime band needs no new version
    overtimePolicies: jsonb('overtime_policies')
      .$type<{ percentage: number; paid: boolean; ratio: number }[]>()
      .notNull()
      .default([]),
    // Only a version that uses the hours bank has its legal basis and deadline, so the others keep them null
    bankBasis: text('bank_basis'),
    bankDeadlineMode: text('bank_deadline_mode'),
    bankDeadlineMonths: integer('bank_deadline_months'),
    bankDeadlineDays: integer('bank_deadline_days'),
    // The limits of the balance a collective agreement may set (#224), in minutes, the floor as a positive number
    bankCeiling: integer('bank_ceiling'),
    bankFloor: integer('bank_floor'),
    absenceTreatment: text('absence_treatment').notNull().default('bank'),
    // Only the `rest` treatment can fail (no day off left in the month), so the others keep it null
    absenceFallback: text('absence_fallback'),
    // Null until the company chooses, and then the holiday follows the schedule (#333)
    holidaySchedule: text('holiday_schedule'),
    holidayTreatment: text('holiday_treatment').notNull().default('overtime'),
    // Only the `rest` treatment credits a day off, so the others keep the mode and the minutes null
    holidayRestMode: text('holiday_rest_mode'),
    holidayRestMinutes: integer('holiday_rest_minutes'),
    holidayLimit: integer('holiday_limit'),
    // By dismissal reason (#161), since the agreements usually discount it only when the employee resigns or is dismissed for cause
    terminationNegativeBalances: jsonb('termination_negative_balances')
      .$type<Record<string, string>>()
      .notNull(),
    nightWork: boolean('night_work').notNull().default(false),
    // Only a version with the night work turned on has these settings, so the others keep them null
    nightStart: integer('night_start'),
    nightEnd: integer('night_end'),
    nightReducedHour: boolean('night_reduced_hour'),
    nightPercentage: integer('night_percentage'),
    nightExtension: boolean('night_extension'),
    // CLT art. 58-A, §§ 3º and 5º: the part-time overtime has no hours bank, only the following week
    partTimeOvertimeDestination: text('part_time_overtime_destination')
      .notNull()
      .default('pay'),
    // CLT art. 74, § 4º: the agreement that allows the records by exception, null while they are off (#167)
    exceptionBasis: text('exception_basis'),
    // The longest paid break, a coffee break a company grants beyond the law, which is worked (TST, Súmula 118);
    // null while they are off (#200)
    paidBreakMax: integer('paid_break_max'),
    // Lei 605/1949, art. 6º: whether the lateness and the early leave also take the paid rest of the week (#225)
    weeklyRestLoss: text('weekly_rest_loss').notNull().default('absence'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('journey_regime_versions_company_id_start_date_key').on(
      table.companyId,
      table.startDate
    ),
    index('journey_regime_versions_company_id_idx').on(table.companyId),
    foreignKey({
      name: 'journey_regime_versions_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// The band without an upper limit holds the remaining hours of the day kind, so a kind has one at most
export const overtimeBands = pgTable(
  'overtime_bands',
  {
    id: id(),
    dayKind: text('day_kind').notNull(),
    upTo: integer('up_to'),
    percentage: integer('percentage').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('overtime_bands_company_id_day_kind_up_to_key')
      .on(table.companyId, table.dayKind, table.upTo)
      .nullsNotDistinct(),
    index('overtime_bands_company_id_idx').on(table.companyId),
    foreignKey({
      name: 'overtime_bands_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

export const devicesSessions = pgTable(
  'devices_sessions',
  {
    id: id(),
    token: text('token').notNull(),
    deviceCredentialsId: text('deviceCredentialsId').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('devices_sessions_deviceCredentialsId_key').on(
      table.deviceCredentialsId
    ),
    foreignKey({
      name: 'devices_sessions_deviceCredentialsId_fkey',
      columns: [table.deviceCredentialsId],
      foreignColumns: [devicesCredentials.id]
    })
  ]
)

export const authUsers = pgTable(
  'auth_users',
  {
    id: id(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    mustChangePassword: boolean('must_change_password')
      .notNull()
      .default(false),
    // Creates the companies and their owners (#255), without seeing their data unless a member
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    ...timestamps()
  },
  (table) => [unique('auth_users_email_key').on(table.email)]
)

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: id(),
    token: text('token').notNull(),
    expiresAt: datetime('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id').notNull(),
    activeOrganizationId: text('active_company_id'),
    ...timestamps()
  },
  (table) => [
    unique('auth_sessions_token_key').on(table.token),
    index('auth_sessions_user_id_idx').on(table.userId),
    foreignKey({
      name: 'auth_sessions_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [authUsers.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'auth_sessions_active_company_id_fkey',
      columns: [table.activeOrganizationId],
      foreignColumns: [companies.id]
    }).onDelete('set null')
  ]
)

export const authAccounts = pgTable(
  'auth_accounts',
  {
    id: id(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: datetime('access_token_expires_at'),
    refreshTokenExpiresAt: datetime('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    ...timestamps()
  },
  (table) => [
    index('auth_accounts_user_id_idx').on(table.userId),
    foreignKey({
      name: 'auth_accounts_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [authUsers.id]
    }).onDelete('cascade')
  ]
)

export const authVerifications = pgTable(
  'auth_verifications',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: datetime('expires_at').notNull(),
    ...timestamps()
  },
  (table) => [index('auth_verifications_identifier_idx').on(table.identifier)]
)

export const members = pgTable(
  'members',
  {
    id: id(),
    role: text('role').notNull(),
    organizationId: text('company_id').notNull(),
    userId: text('auth_user_id').notNull(),
    createdAt: datetime('created_at').notNull().defaultNow()
  },
  (table) => [
    unique('members_company_id_auth_user_id_key').on(
      table.organizationId,
      table.userId
    ),
    index('members_auth_user_id_idx').on(table.userId),
    foreignKey({
      name: 'members_company_id_fkey',
      columns: [table.organizationId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'members_auth_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [authUsers.id]
    }).onDelete('cascade')
  ]
)

export const invitations = pgTable(
  'invitations',
  {
    id: id(),
    email: text('email').notNull(),
    role: text('role'),
    status: text('status').notNull(),
    expiresAt: datetime('expires_at').notNull(),
    organizationId: text('company_id').notNull(),
    inviterId: text('inviter_id').notNull(),
    createdAt: datetime('created_at').notNull().defaultNow()
  },
  (table) => [
    index('invitations_company_id_idx').on(table.organizationId),
    foreignKey({
      name: 'invitations_company_id_fkey',
      columns: [table.organizationId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'invitations_inviter_id_fkey',
      columns: [table.inviterId],
      foreignColumns: [authUsers.id]
    }).onDelete('cascade')
  ]
)

export const users = pgTable(
  'users',
  {
    id: id(),
    name: text('name').notNull(),
    // A clock of Portaria 671 identifies the employee by the CPF and has no PIS (#340)
    pis: text('pis'),
    cpf: text('cpf'),
    code: text('code').notNull(),
    templatesCount: integer('templates_count').notNull(),
    password: text('password').notNull(),
    rfid: text('rfid').notNull(),
    bars: text('bars').notNull(),
    registration: text('registration').notNull(),
    payrollNumber: text('payroll_number'),
    admissionDate: datetime('admission_date'),
    position: text('position'),
    department: text('department'),
    payrollPositionActive: boolean('payroll_position_active')
      .notNull()
      .default(true),
    status: text('status').notNull().default('registered'),
    // The former employees saved from the AFD are dismissed without a date, so they have no termination
    dismissalDate: dateOnly('dismissal_date'),
    // Saved with the dismissal date, so the employees dismissed before #161 and the former employees saved from the AFD have none
    dismissalReason: text('dismissal_reason'),
    sex: text('sex'),
    contractType: text('contract_type').notNull().default('full-time'),
    // The inciso of CLT art. 62, saved only for an employee outside the journey control
    untrackedReason: text('untracked_reason'),
    // The limit of the part-time, apprentice or intern contract, so the other types keep it null (#163)
    contractVariant: text('contract_variant'),
    // The weekly hours of a part-time contract, in minutes
    contractWeeklyMinutes: integer('contract_weekly_minutes'),
    birthDate: dateOnly('birth_date'),
    // The exemption only leaves the employee out of the alert of the paid breaks not punched, since an exempt
    // employee usually doesn't punch them (#200)
    paidBreakExempt: boolean('paid_break_exempt').notNull().default(false),
    // No longer used: `device_users` says on which devices the employee is (#346)
    // Whether the device listed the employee in the last synchronization, or a command since registered or
    // removed them, so a dismissed employee still on it is a pending item (#231)
    onDevice: boolean('on_device').notNull().default(false),
    companyId: text('companyId').notNull(),
    authUserId: text('auth_user_id'),
    ...timestamps()
  },
  (table) => [
    unique('users_companyId_pis_key').on(table.companyId, table.pis),
    unique('users_companyId_auth_user_id_key').on(
      table.companyId,
      table.authUserId
    ),
    index('users_companyId_idx_33acc5ed').on(table.companyId),
    foreignKey({
      name: 'users_companyId_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }),
    foreignKey({
      name: 'users_auth_user_id_fkey',
      columns: [table.authUserId],
      foreignColumns: [authUsers.id]
    }).onDelete('set null')
  ]
)

// The devices each employee is registered on: the ones that listed them in their last synchronization, or a
// command since registered them on (#346)
export const deviceUsers = pgTable(
  'device_users',
  {
    id: id(),
    deviceId: text('device_id').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('device_users_device_id_user_id_key').on(
      table.deviceId,
      table.userId
    ),
    index('device_users_user_id_idx').on(table.userId),
    foreignKey({
      name: 'device_users_device_id_fkey',
      columns: [table.deviceId],
      foreignColumns: [devices.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'device_users_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The contracts before the current one, which stays in `users`: a readmission keeps the previous one, since its
// termination was paid and a readmission within 60 days continues its acquisition period (CLT art. 133, I, #182)
export const userEmployments = pgTable(
  'user_employments',
  {
    id: id(),
    admissionDate: dateOnly('admission_date'),
    dismissalDate: dateOnly('dismissal_date').notNull(),
    dismissalReason: text('dismissal_reason'),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('user_employments_user_id_dismissal_date_key').on(
      table.userId,
      table.dismissalDate
    ),
    check(
      'user_employments_dates_check',
      sql`${table.admissionDate} is null or ${table.admissionDate} <= ${table.dismissalDate}`
    ),
    foreignKey({
      name: 'user_employments_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

export const punchRecords = pgTable(
  'punch_records',
  {
    id: id(),
    // Null only in a punch the previous version saved while this one was being deployed. A later release
    // fills them again, makes it required and drops the PIS, which new punches no longer have (#340)
    userId: text('user_id'),
    pis: text('pis'),
    datetime: datetime('datetime').notNull(),
    afdDatetime: datetime('afd_datetime'),
    nsr: integer('nsr'),
    deviceId: text('device_id'),
    registrationType: text('registration_type'),
    hexadecimalCheckDigit: text('hexadecimal_check_digit'),
    // The Espelho de Ponto and the AEJ keep the punches of the device apart from the ones the company
    // included or disregarded, each with its reason (Portaria 671, art. 84, V, and Anexo VI) (#143)
    origin: text('origin').notNull().default('device'),
    reason: text('reason'),
    disregardedAt: datetime('disregarded_at'),
    disregardReason: text('disregard_reason'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    // The NSR restarts on a new device (#208)
    unique('punch_records_device_id_nsr_key').on(table.deviceId, table.nsr),
    index('punch_records_company_id_pis_idx').on(table.companyId, table.pis),
    index('punch_records_company_id_user_id_idx').on(
      table.companyId,
      table.userId
    ),
    foreignKey({
      name: 'punch_records_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'punch_records_device_id_fkey',
      columns: [table.deviceId],
      foreignColumns: [devices.id]
    }),
    foreignKey({
      name: 'punch_records_company_id_pis_fkey',
      columns: [table.companyId, table.pis],
      foreignColumns: [users.companyId, users.pis]
    }).onDelete('cascade')
  ]
)

// Who treated each punch, when and what changed, for an inspection or a labor claim (#197). A removed punch
// keeps its events, so `punch_record_id` has no foreign key, and the employee's discard (#170) takes them
// through the employee. The actor's name is copied, since the member may leave the company
export const punchRecordEvents = pgTable(
  'punch_record_events',
  {
    id: id(),
    punchRecordId: text('punch_record_id').notNull(),
    action: text('action').notNull(),
    source: text('source').notNull().default('manual'),
    datetime: datetime('datetime'),
    previousDatetime: datetime('previous_datetime'),
    reason: text('reason'),
    previousReason: text('previous_reason'),
    actorId: text('actor_id'),
    actorName: text('actor_name').notNull(),
    // Like in the punches (#340)
    userId: text('user_id'),
    pis: text('pis'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('punch_record_events_company_id_pis_idx').on(
      table.companyId,
      table.pis
    ),
    index('punch_record_events_company_id_user_id_idx').on(
      table.companyId,
      table.userId
    ),
    foreignKey({
      name: 'punch_record_events_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    index('punch_record_events_punch_record_id_idx').on(table.punchRecordId),
    foreignKey({
      name: 'punch_record_events_company_id_pis_fkey',
      columns: [table.companyId, table.pis],
      foreignColumns: [users.companyId, users.pis]
    }).onDelete('cascade'),
    foreignKey({
      name: 'punch_record_events_actor_id_fkey',
      columns: [table.actorId],
      foreignColumns: [authUsers.id]
    }).onDelete('set null')
  ]
)

// Who changed what outside the punches, for an inspection or a labor claim (#226). `entity_id` has no foreign
// key, so a removed record keeps its events, and the employee's discard (#170) takes theirs through
// `user_id`. `actor_id` has none either: the log outlives the account, and the member's name is copied,
// as they may leave the company
export const auditEvents = pgTable(
  'audit_events',
  {
    id: id(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    action: text('action').notNull(),
    source: text('source').notNull().default('manual'),
    summary: text('summary').notNull(),
    before: jsonb('before').$type<Record<string, unknown>>(),
    after: jsonb('after').$type<Record<string, unknown>>(),
    userId: text('user_id'),
    actorId: text('actor_id'),
    actorName: text('actor_name').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('audit_events_company_id_created_at_idx').on(
      table.companyId,
      table.createdAt
    ),
    index('audit_events_user_id_idx').on(table.userId),
    foreignKey({
      name: 'audit_events_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'audit_events_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

export const shiftPatterns = pgTable(
  'shift_patterns',
  {
    id: id(),
    name: text('name').notNull(),
    // A weekly pattern starts its cycle on Monday, so each link's cycle day follows the weekday (#299)
    kind: text('kind').notNull().default('cycle'),
    monthlyCompensation: boolean('monthly_compensation')
      .notNull()
      .default(false),
    compensatedHolidays: boolean('compensated_holidays')
      .notNull()
      .default(false),
    // The end belongs to the pattern, not to each version: a version already ends the day before the
    // next one, so an end per version would leave gaps between them (#293)
    endDate: dateOnly('end_date'),
    // In place of the regime's, for a pattern whose longer days are compensated in the same week (#334)
    dailyLimit: integer('daily_limit'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    // The name is how the user tells the patterns apart, so a case difference doesn't make a new one
    uniqueIndex('shift_patterns_company_id_name_key').on(
      table.companyId,
      sql`lower(${table.name})`
    ),
    index('shift_patterns_company_id_idx').on(table.companyId),
    foreignKey({
      name: 'shift_patterns_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

export const shiftPatternVersions = pgTable(
  'shift_pattern_versions',
  {
    id: id(),
    startDate: dateOnly('start_date').notNull(),
    cycleLength: integer('cycle_length').notNull(),
    // CLT art. 74, § 2º: the employee punches only the entry and the exit, and the break of the schedule counts
    preAssignedBreak: boolean('pre_assigned_break').notNull().default(false),
    // The stages of the monthly rotation (A, B, C...), 0 without one: each link moves to the next one every
    // month (#300)
    rotationStages: integer('rotation_stages').notNull().default(0),
    shiftPatternId: text('shift_pattern_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('shift_pattern_versions_shift_pattern_id_start_date_key').on(
      table.shiftPatternId,
      table.startDate
    ),
    index('shift_pattern_versions_shift_pattern_id_idx').on(
      table.shiftPatternId
    ),
    foreignKey({
      name: 'shift_pattern_versions_shift_pattern_id_fkey',
      columns: [table.shiftPatternId],
      foreignColumns: [shiftPatterns.id]
    }).onDelete('cascade')
  ]
)

// A time past midnight is saved above 1440 minutes, so a night shift stays in the day it starts
export const shiftPatternVersionDays = pgTable(
  'shift_pattern_version_days',
  {
    id: id(),
    cycleDay: integer('cycle_day').notNull(),
    entry1: integer('entry_1'),
    exit1: integer('exit_1'),
    entry2: integer('entry_2'),
    exit2: integer('exit_2'),
    entry3: integer('entry_3'),
    exit3: integer('exit_3'),
    // The normal load of the day, below the times when part of them is planned overtime; null is the
    // whole time (#300)
    normalMinutes: integer('normal_minutes'),
    versionId: text('version_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('shift_pattern_version_days_version_id_cycle_day_key').on(
      table.versionId,
      table.cycleDay
    ),
    index('shift_pattern_version_days_version_id_idx').on(table.versionId),
    foreignKey({
      name: 'shift_pattern_version_days_version_id_fkey',
      columns: [table.versionId],
      foreignColumns: [shiftPatternVersions.id]
    }).onDelete('cascade')
  ]
)

// A period of the month with times of its own, by the days of the month: an end before the start runs
// into the next month (#300)
export const shiftPatternPeriods = pgTable(
  'shift_pattern_periods',
  {
    id: id(),
    position: integer('position').notNull(),
    startDay: integer('start_day').notNull(),
    endDay: integer('end_day').notNull(),
    versionId: text('version_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('shift_pattern_periods_version_id_position_key').on(
      table.versionId,
      table.position
    ),
    index('shift_pattern_periods_version_id_idx').on(table.versionId),
    foreignKey({
      name: 'shift_pattern_periods_version_id_fkey',
      columns: [table.versionId],
      foreignColumns: [shiftPatternVersions.id]
    }).onDelete('cascade')
  ]
)

// The dates of a period in one month, which replace the ones of its days of the month there (#300)
export const shiftPatternPeriodMonths = pgTable(
  'shift_pattern_period_months',
  {
    id: id(),
    month: dateOnly('month').notNull(),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date').notNull(),
    periodId: text('period_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('shift_pattern_period_months_period_id_month_key').on(
      table.periodId,
      table.month
    ),
    index('shift_pattern_period_months_period_id_idx').on(table.periodId),
    foreignKey({
      name: 'shift_pattern_period_months_period_id_fkey',
      columns: [table.periodId],
      foreignColumns: [shiftPatternPeriods.id]
    }).onDelete('cascade')
  ]
)

// The times of a period, of a stage of the rotation or of both, apart from the version's days so every
// reader of those keeps the base times; a variant has only workdays, since the days off are the same (#300)
export const shiftPatternVariantDays = pgTable(
  'shift_pattern_variant_days',
  {
    id: id(),
    period: integer('period'),
    stage: integer('stage'),
    cycleDay: integer('cycle_day').notNull(),
    entry1: integer('entry_1'),
    exit1: integer('exit_1'),
    entry2: integer('entry_2'),
    exit2: integer('exit_2'),
    entry3: integer('entry_3'),
    exit3: integer('exit_3'),
    normalMinutes: integer('normal_minutes'),
    versionId: text('version_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('shift_pattern_variant_days_version_id_period_stage_cycle_day_key')
      .on(table.versionId, table.period, table.stage, table.cycleDay)
      .nullsNotDistinct(),
    index('shift_pattern_variant_days_version_id_idx').on(table.versionId),
    foreignKey({
      name: 'shift_pattern_variant_days_version_id_fkey',
      columns: [table.versionId],
      foreignColumns: [shiftPatternVersions.id]
    }).onDelete('cascade')
  ]
)

// An employee may follow several patterns at once, so the links have no unique start date per user
export const shiftAssignments = pgTable(
  'shift_assignments',
  {
    id: id(),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date'),
    cycleStartDay: integer('cycle_start_day').notNull(),
    // The weekdays the employee is off beyond the pattern's days off, so one pattern serves several
    // employees (#299)
    daysOff: integer('days_off').array().notNull().default([]),
    // The stage of the monthly rotation in the month of the start, null when the pattern has none (#300)
    rotationStage: integer('rotation_stage'),
    userId: text('user_id').notNull(),
    shiftPatternId: text('shift_pattern_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('shift_assignments_user_id_idx').on(table.userId),
    index('shift_assignments_shift_pattern_id_idx').on(table.shiftPatternId),
    foreignKey({
      name: 'shift_assignments_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    // Removing a pattern would erase the history of the employees who followed it
    foreignKey({
      name: 'shift_assignments_shift_pattern_id_fkey',
      columns: [table.shiftPatternId],
      foreignColumns: [shiftPatterns.id]
    }).onDelete('restrict')
  ]
)

// From its month on, the link is in this stage of the rotation, which keeps moving one a month from it, so
// an employee keeps or changes the stage without a new link (#300)
export const shiftAssignmentStages = pgTable(
  'shift_assignment_stages',
  {
    id: id(),
    month: dateOnly('month').notNull(),
    stage: integer('stage').notNull(),
    assignmentId: text('assignment_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('shift_assignment_stages_assignment_id_month_key').on(
      table.assignmentId,
      table.month
    ),
    index('shift_assignment_stages_assignment_id_idx').on(table.assignmentId),
    foreignKey({
      name: 'shift_assignment_stages_assignment_id_fkey',
      columns: [table.assignmentId],
      foreignColumns: [shiftAssignments.id]
    }).onDelete('cascade')
  ]
)

export const shiftAdjustments = pgTable(
  'shift_adjustments',
  {
    id: id(),
    date: dateOnly('date').notNull(),
    kind: text('kind').notNull(),
    entry1: integer('entry_1'),
    exit1: integer('exit_1'),
    entry2: integer('entry_2'),
    exit2: integer('exit_2'),
    entry3: integer('entry_3'),
    exit3: integer('exit_3'),
    userId: text('user_id').notNull(),
    shiftAssignmentId: text('shift_assignment_id'),
    origin: text('origin').notNull().default('manual'),
    // An absence that uses a day off swaps two days, so removing one of them removes the other (#136)
    linkedDate: dateOnly('linked_date'),
    // The rest swap the employee asked for, whose note the calendar and the day menu show (#228)
    employeeRequestId: text('employee_request_id'),
    ...timestamps()
  },
  (table) => [
    unique('shift_adjustments_user_id_date_key').on(table.userId, table.date),
    index('shift_adjustments_shift_assignment_id_idx').on(
      table.shiftAssignmentId
    ),
    foreignKey({
      name: 'shift_adjustments_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'shift_adjustments_shift_assignment_id_fkey',
      columns: [table.shiftAssignmentId],
      foreignColumns: [shiftAssignments.id]
    }).onDelete('cascade')
  ]
)

// The days whose pre-assigned break wasn't granted, so it isn't taken from the journey (#180)
export const ungrantedBreaks = pgTable(
  'ungranted_breaks',
  {
    id: id(),
    date: dateOnly('date').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('ungranted_breaks_user_id_date_key').on(table.userId, table.date),
    foreignKey({
      name: 'ungranted_breaks_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The days whose punches out of the schedule the editor accepted, with the reason when it was justified, so the
// alert leaves the day without changing its balance (#234)
export const scheduleAcceptances = pgTable(
  'schedule_acceptances',
  {
    id: id(),
    date: dateOnly('date').notNull(),
    userId: text('user_id').notNull(),
    note: text('note'),
    ...timestamps()
  },
  (table) => [
    unique('schedule_acceptances_user_id_date_key').on(
      table.userId,
      table.date
    ),
    foreignKey({
      name: 'schedule_acceptances_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The absences of the days without punches under the records by exception, which would otherwise count as
// worked by the schedule (#167)
export const exceptionAbsences = pgTable(
  'exception_absences',
  {
    id: id(),
    date: dateOnly('date').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('exception_absences_user_id_date_key').on(table.userId, table.date),
    foreignKey({
      name: 'exception_absences_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The absences discounted from the salary case by case instead of going to the hours bank (#286), which also
// take the paid rest of the week (Lei 605/1949, art. 6º)
export const salaryAbsences = pgTable(
  'salary_absences',
  {
    id: id(),
    date: dateOnly('date').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('salary_absences_user_id_date_key').on(table.userId, table.date),
    foreignKey({
      name: 'salary_absences_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The time at the disposal of the company outside the journey (CLT art. 244, §§ 2º and 3º, #168): the on-call
// time at home (sobreaviso) and the standby time at the company (prontidão)
export const standbyPeriods = pgTable(
  'standby_periods',
  {
    id: id(),
    type: text('type').notNull(),
    startsAt: datetime('starts_at').notNull(),
    endsAt: datetime('ends_at').notNull(),
    // CLT art. 244, § 4º: without it, the standby time has a meal hour that doesn't count
    mealFacility: boolean('meal_facility').notNull().default(true),
    note: text('note'),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('standby_periods_user_id_idx').on(table.userId),
    foreignKey({
      name: 'standby_periods_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The nursing breaks of an employee (CLT art. 396, #169): 1 or 2 breaks of 30 minutes a day, starting at the
// times agreed with the company (§ 2º), in minutes from midnight
export const nursingBreakPeriods = pgTable(
  'nursing_break_periods',
  {
    id: id(),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date').notNull(),
    breakTimes: integer('break_times').array().notNull(),
    note: text('note'),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('nursing_break_periods_user_id_idx').on(table.userId),
    check(
      'nursing_break_periods_dates_check',
      sql`${table.startDate} <= ${table.endDate}`
    ),
    check(
      'nursing_break_periods_break_times_check',
      sql`cardinality(${table.breakTimes}) between 1 and 2`
    ),
    foreignKey({
      name: 'nursing_break_periods_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

export const holidays = pgTable(
  'holidays',
  {
    id: id(),
    date: dateOnly('date'),
    name: text('name').notNull(),
    scope: text('scope').notNull(),
    recurrence: text('recurrence').notNull(),
    easterOffset: integer('easter_offset'),
    firstYear: integer('first_year'),
    lastYear: integer('last_year'),
    optional: boolean('optional').notNull().default(false),
    // Null follows the regime in effect on the date (#333)
    schedule: text('schedule'),
    opensAt: integer('opens_at'),
    closesAt: integer('closes_at'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    check(
      'holidays_recurrence_check',
      sql`(${table.recurrence} = 'once' AND ${table.date} IS NOT NULL AND ${table.easterOffset} IS NULL AND ${table.firstYear} IS NULL AND ${table.lastYear} IS NULL)
        OR (${table.recurrence} = 'yearly' AND ${table.date} IS NOT NULL AND ${table.easterOffset} IS NULL)
        OR (${table.recurrence} = 'easter' AND ${table.date} IS NULL AND ${table.easterOffset} IS NOT NULL)`
    ),
    index('holidays_company_id_idx_1303a718').on(table.companyId),
    foreignKey({
      name: 'holidays_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

export const justificationTypes = pgTable(
  'justification_types',
  {
    id: id(),
    name: text('name').notNull(),
    description: text('description'),
    effect: text('effect').notNull(),
    vacationEffect: text('vacation_effect').notNull().default('none'),
    // Whether the absenteeism counts the type as an absence, apart from its effect on the hours bank (#223)
    countsAsAbsence: boolean('counts_as_absence').notNull().default(false),
    // Whether the employee may ask for it in /meu-ponto (#227)
    requestable: boolean('requestable').notNull().default(false),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    // The name is how the user tells the types apart, so a case difference doesn't make a new one
    uniqueIndex('justification_types_company_id_name_key').on(
      table.companyId,
      sql`lower(${table.name})`
    ),
    index('justification_types_company_id_idx_1303a718').on(table.companyId),
    foreignKey({
      name: 'justification_types_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// The type each code of an imported report stands for, so an import asks only once per code (#98)
export const justificationCodeMappings = pgTable(
  'justification_code_mappings',
  {
    id: id(),
    format: text('format').notNull(),
    code: text('code').notNull(),
    companyId: text('company_id').notNull(),
    typeId: text('type_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('justification_code_mappings_company_id_format_code_key').on(
      table.companyId,
      table.format,
      table.code
    ),
    index('justification_code_mappings_type_id_idx_907568e1').on(table.typeId),
    foreignKey({
      name: 'justification_code_mappings_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'justification_code_mappings_type_id_fkey',
      columns: [table.typeId],
      foreignColumns: [justificationTypes.id]
    }).onDelete('cascade')
  ]
)

// The company's reasons to include or disregard a punch. A punch keeps the text of the reason, since the AEJ
// records the reason given when it was treated, whatever the list holds later (#67)
export const punchReasons = pgTable(
  'punch_reasons',
  {
    id: id(),
    name: text('name').notNull(),
    description: text('description'),
    inclusion: boolean('inclusion').notNull(),
    disregard: boolean('disregard').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    uniqueIndex('punch_reasons_company_id_name_key').on(
      table.companyId,
      sql`lower(${table.name})`
    ),
    foreignKey({
      name: 'punch_reasons_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// The reason each motive of an imported report stands for, so an import asks only once per motive (#67)
export const punchReasonMappings = pgTable(
  'punch_reason_mappings',
  {
    id: id(),
    format: text('format').notNull(),
    treatment: text('treatment').notNull(),
    motive: text('motive').notNull(),
    companyId: text('company_id').notNull(),
    reasonId: text('reason_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('punch_reason_mappings_company_id_format_treatment_motive_key').on(
      table.companyId,
      table.format,
      table.treatment,
      table.motive
    ),
    index('punch_reason_mappings_reason_id_idx').on(table.reasonId),
    foreignKey({
      name: 'punch_reason_mappings_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'punch_reason_mappings_reason_id_fkey',
      columns: [table.reasonId],
      foreignColumns: [punchReasons.id]
    }).onDelete('cascade')
  ]
)

export const justifications = pgTable(
  'justifications',
  {
    id: id(),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date').notNull(),
    startTime: integer('start_time'),
    endTime: integer('end_time'),
    note: text('note'),
    userId: text('user_id').notNull(),
    typeId: text('type_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('justifications_user_id_idx_6c952402').on(table.userId),
    index('justifications_type_id_idx_907568e1').on(table.typeId),
    foreignKey({
      name: 'justifications_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'justifications_type_id_fkey',
      columns: [table.typeId],
      foreignColumns: [justificationTypes.id]
    })
  ]
)

// What the employee asks in /meu-ponto, which an editor approves or refuses (#227). No attachment is kept, not
// even the medical certificate, since it is health data (LGPD, art. 11). The punch reason and the reviewer's name
// are copied, as the included punch keeps the reason's text and the member may leave the company. The punch or
// justification the approval created has no foreign key, so removing it later keeps the request's history
export const employeeRequests = pgTable(
  'employee_requests',
  {
    id: id(),
    type: text('type').notNull(),
    status: text('status').notNull().default('pending'),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date').notNull(),
    // The workday a rest swap turns into a day off, while the start date is the day off it turns into a workday
    newRestDate: dateOnly('new_rest_date'),
    time: integer('time'),
    punchReason: text('punch_reason'),
    justificationTypeId: text('justification_type_id'),
    note: text('note'),
    reviewerId: text('reviewer_id'),
    reviewerName: text('reviewer_name'),
    reviewedAt: datetime('reviewed_at'),
    reviewNote: text('review_note'),
    punchRecordId: text('punch_record_id'),
    justificationId: text('justification_id'),
    userId: text('user_id').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('employee_requests_company_id_status_idx').on(
      table.companyId,
      table.status
    ),
    index('employee_requests_user_id_idx').on(table.userId),
    foreignKey({
      name: 'employee_requests_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'employee_requests_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'employee_requests_justification_type_id_fkey',
      columns: [table.justificationTypeId],
      foreignColumns: [justificationTypes.id]
    }).onDelete('set null')
  ]
)

// The calendar months an editor sends to the employee to sign (#229), one row per employee and month, kept
// when sent again
export const timeSheetSignatureRequests = pgTable(
  'time_sheet_signature_requests',
  {
    id: id(),
    // The first day of the calendar month
    month: dateOnly('month').notNull(),
    // Without a foreign key, so the request outlives the account of the member who sent it
    sentById: text('sent_by_id').notNull(),
    sentByName: text('sent_by_name').notNull(),
    sentAt: datetime('sent_at').notNull(),
    userId: text('user_id').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('time_sheet_signature_requests_user_id_month_key').on(
      table.userId,
      table.month
    ),
    index('time_sheet_signature_requests_company_id_month_idx').on(
      table.companyId,
      table.month
    ),
    foreignKey({
      name: 'time_sheet_signature_requests_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'time_sheet_signature_requests_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// Every answer is kept, so an outdated one still proves what the employee agreed to then: the last one counts
export const timeSheetSignatures = pgTable(
  'time_sheet_signatures',
  {
    id: id(),
    agreed: boolean('agreed').notNull(),
    comment: text('comment'),
    // The SHA-256 of the time sheet the employee answered, which tells when the month changed after it
    hash: text('hash').notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    answeredAt: datetime('answered_at').notNull(),
    requestId: text('request_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('time_sheet_signatures_request_id_idx').on(table.requestId),
    foreignKey({
      name: 'time_sheet_signatures_request_id_fkey',
      columns: [table.requestId],
      foreignColumns: [timeSheetSignatureRequests.id]
    }).onDelete('cascade')
  ]
)

export const hoursBankClosings = pgTable(
  'hours_bank_closings',
  {
    id: id(),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date').notNull(),
    initial: boolean('initial').notNull().default(false),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('hours_bank_closings_company_id_end_date_key').on(
      table.companyId,
      table.endDate
    ),
    index('hours_bank_closings_company_id_idx_1303a718').on(table.companyId),
    foreignKey({
      name: 'hours_bank_closings_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

export const hoursBankBalances = pgTable(
  'hours_bank_balances',
  {
    id: id(),
    previousBalance: integer('previous_balance').notNull(),
    absence: integer('absence').notNull(),
    lateness: integer('lateness').notNull(),
    earlyLeave: integer('early_leave').notNull().default(0),
    compensation: integer('compensation').notNull(),
    overtime: jsonb('overtime')
      .$type<{ percentage: number; minutes: number }[]>()
      .notNull(),
    adjustment: integer('adjustment').notNull(),
    banked: integer('banked').notNull().default(0),
    expired: integer('expired').notNull().default(0),
    // The hours over the ceiling of the regime, paid, and under its floor, discounted from the salary (#224)
    overCeiling: integer('over_ceiling').notNull().default(0),
    underFloor: integer('under_floor').notNull().default(0),
    // The balance hours the editor chose to pay, which leave the oldest lots (#286)
    paid: integer('paid').notNull().default(0),
    payable: jsonb('payable')
      .$type<{ percentage: number; minutes: number }[]>()
      .notNull()
      .default([]),
    lots: jsonb('lots')
      .$type<
        {
          date: string
          percentage: number
          ratio: number
          minutes: number
          // Only the part-time overtime has a deadline of its own, which a later contract change must not move
          expiryDate?: string
        }[]
      >()
      .notNull()
      .default([]),
    salaryAbsence: integer('salary_absence').notNull().default(0),
    salaryAbsenceDays: integer('salary_absence_days').notNull().default(0),
    lostWeeklyRests: integer('lost_weekly_rests').notNull().default(0),
    lostHolidays: jsonb('lost_holidays')
      .$type<string[]>()
      .notNull()
      .default([]),
    holidayRest: integer('holiday_rest').notNull().default(0),
    suppressedBreak: integer('suppressed_break').notNull().default(0),
    suppressedRest: integer('suppressed_rest').notNull().default(0),
    onCall: integer('on_call').notNull().default(0),
    standby: integer('standby').notNull().default(0),
    // The night hours by the percentage of the regime in effect, since a period may cross two versions
    night: jsonb('night')
      .$type<{ percentage: number; minutes: number }[]>()
      .notNull()
      .default([]),
    // The calendar months of the period, saved since a closing may end in the middle of one and the bank statement
    // shows the closed values (#219)
    months: jsonb('months')
      .$type<
        {
          initialDate: string
          finalDate: string
          previousBalance: number
          credit: number
          debit: number
          adjustment: number
          expired: number
          // Missing in the months saved before #224
          overCeiling?: number
          underFloor?: number
          // Missing in the months saved before #286
          paid?: number
          balance: number
        }[]
      >()
      .notNull()
      .default([]),
    balance: integer('balance').notNull(),
    // The end of the termination this balance copies, so a period holding a readmission keeps the termination of
    // the previous contract apart from the balance of the new one (#182)
    terminationEndDate: dateOnly('termination_end_date'),
    closingId: text('closing_id').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('hours_bank_balances_closing_user_termination_key')
      .on(table.closingId, table.userId, table.terminationEndDate)
      .nullsNotDistinct(),
    index('hours_bank_balances_closing_id_idx_67d1d3e9').on(table.closingId),
    index('hours_bank_balances_user_id_idx_6c952402').on(table.userId),
    foreignKey({
      name: 'hours_bank_balances_closing_id_fkey',
      columns: [table.closingId],
      foreignColumns: [hoursBankClosings.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'hours_bank_balances_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// CLT art. 59, § 3º: the termination closes one employee's bank on the dismissal date, apart from the
// company's closings, since the termination is paid before the period closes (#142)
export const hoursBankTerminations = pgTable(
  'hours_bank_terminations',
  {
    id: id(),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date').notNull(),
    previousBalance: integer('previous_balance').notNull(),
    absence: integer('absence').notNull(),
    salaryAbsence: integer('salary_absence').notNull(),
    salaryAbsenceDays: integer('salary_absence_days').notNull(),
    lostWeeklyRests: integer('lost_weekly_rests').notNull(),
    lostHolidays: jsonb('lost_holidays')
      .$type<string[]>()
      .notNull()
      .default([]),
    holidayRest: integer('holiday_rest').notNull(),
    suppressedBreak: integer('suppressed_break').notNull(),
    suppressedRest: integer('suppressed_rest').notNull().default(0),
    onCall: integer('on_call').notNull().default(0),
    standby: integer('standby').notNull().default(0),
    night: jsonb('night')
      .$type<{ percentage: number; minutes: number }[]>()
      .notNull(),
    lateness: integer('lateness').notNull(),
    earlyLeave: integer('early_leave').notNull().default(0),
    compensation: integer('compensation').notNull(),
    overtime: jsonb('overtime')
      .$type<{ percentage: number; minutes: number }[]>()
      .notNull(),
    adjustment: integer('adjustment').notNull(),
    banked: integer('banked').notNull(),
    expired: integer('expired').notNull(),
    overCeiling: integer('over_ceiling').notNull().default(0),
    underFloor: integer('under_floor').notNull().default(0),
    paid: integer('paid').notNull().default(0),
    payable: jsonb('payable')
      .$type<{ percentage: number; minutes: number }[]>()
      .notNull(),
    months: jsonb('months')
      .$type<
        {
          initialDate: string
          finalDate: string
          previousBalance: number
          credit: number
          debit: number
          adjustment: number
          expired: number
          // Missing in the months saved before #224
          overCeiling?: number
          underFloor?: number
          // Missing in the months saved before #286
          paid?: number
          balance: number
        }[]
      >()
      .notNull()
      .default([]),
    // The balance before the settlement: the positive one goes to `payable`, the negative one to `discount`
    finalBalance: integer('final_balance').notNull(),
    discount: integer('discount').notNull(),
    negativeBalanceTreatment: text('negative_balance_treatment'),
    // The treatment of the negative balance depends on it (#161), and the closed periods show the saved one
    dismissalReason: text('dismissal_reason'),
    // The result of a recalculation the editor chose not to apply, so the same difference isn't warned again
    keptHash: text('kept_hash'),
    userId: text('user_id').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    // One per contract, since a readmitted employee keeps the termination of the previous one (#182)
    unique('hours_bank_terminations_user_id_end_date_key').on(
      table.userId,
      table.endDate
    ),
    index('hours_bank_terminations_company_id_idx').on(table.companyId),
    foreignKey({
      name: 'hours_bank_terminations_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'hours_bank_terminations_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

export const hoursBankAdjustments = pgTable(
  'hours_bank_adjustments',
  {
    id: id(),
    date: dateOnly('date').notNull(),
    minutes: integer('minutes').notNull(),
    reason: text('reason').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('hours_bank_adjustments_user_id_idx_6c952402').on(table.userId),
    foreignKey({
      name: 'hours_bank_adjustments_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The balance hours paid case by case, in the minutes of the bank (#286)
export const hoursBankPayments = pgTable(
  'hours_bank_payments',
  {
    id: id(),
    date: dateOnly('date').notNull(),
    minutes: integer('minutes').notNull(),
    note: text('note'),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('hours_bank_payments_user_id_idx').on(table.userId),
    foreignKey({
      name: 'hours_bank_payments_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The acquisition period (CLT art. 130) is saved with each vacation, since one taken after its deadline
// (paid in double, art. 137) falls in the concession period of the next one (#141)
export const vacationPeriods = pgTable(
  'vacation_periods',
  {
    id: id(),
    acquisitionStart: dateOnly('acquisition_start').notNull(),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date').notNull(),
    userId: text('user_id').notNull(),
    justificationId: text('justification_id'),
    collectiveVacationId: text('collective_vacation_id'),
    ...timestamps()
  },
  (table) => [
    unique('vacation_periods_justification_id_key').on(table.justificationId),
    index('vacation_periods_user_id_idx').on(table.userId),
    index('vacation_periods_collective_vacation_id_idx').on(
      table.collectiveVacationId
    ),
    foreignKey({
      name: 'vacation_periods_collective_vacation_id_fkey',
      columns: [table.collectiveVacationId],
      foreignColumns: [collectiveVacations.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'vacation_periods_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'vacation_periods_justification_id_fkey',
      columns: [table.justificationId],
      foreignColumns: [justifications.id]
    }).onDelete('set null')
  ]
)

// The férias coletivas (CLT arts. 139 and 140) of the company, or of a group and the groups inside it
export const collectiveVacations = pgTable(
  'collective_vacations',
  {
    id: id(),
    startDate: dateOnly('start_date').notNull(),
    endDate: dateOnly('end_date').notNull(),
    vacationTypeId: text('vacation_type_id'),
    leaveTypeId: text('leave_type_id'),
    groupId: text('group_id'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('collective_vacations_company_id_idx').on(table.companyId),
    foreignKey({
      name: 'collective_vacations_vacation_type_id_fkey',
      columns: [table.vacationTypeId],
      foreignColumns: [justificationTypes.id]
    }).onDelete('set null'),
    foreignKey({
      name: 'collective_vacations_leave_type_id_fkey',
      columns: [table.leaveTypeId],
      foreignColumns: [justificationTypes.id]
    }).onDelete('set null'),
    foreignKey({
      name: 'collective_vacations_group_id_fkey',
      columns: [table.groupId],
      foreignColumns: [userGroups.id]
    }),
    foreignKey({
      name: 'collective_vacations_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

export const collectiveVacationUsers = pgTable(
  'collective_vacation_users',
  {
    id: id(),
    // Whether a new acquisition period starts on the first day (CLT art. 140)
    restarts: boolean('restarts').notNull(),
    collectiveVacationId: text('collective_vacation_id').notNull(),
    userId: text('user_id').notNull(),
    // The paid leave of the days past the ones the employee is entitled to
    leaveJustificationId: text('leave_justification_id'),
    ...timestamps()
  },
  (table) => [
    unique('collective_vacation_users_collective_vacation_id_user_id_key').on(
      table.collectiveVacationId,
      table.userId
    ),
    index('collective_vacation_users_user_id_idx').on(table.userId),
    foreignKey({
      name: 'collective_vacation_users_collective_vacation_id_fkey',
      columns: [table.collectiveVacationId],
      foreignColumns: [collectiveVacations.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'collective_vacation_users_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'collective_vacation_users_leave_justification_id_fkey',
      columns: [table.leaveJustificationId],
      foreignColumns: [justifications.id]
    }).onDelete('set null')
  ]
)

// The abono pecuniário (CLT art. 143): the employee sells a third of the days of the acquisition period
export const vacationSales = pgTable(
  'vacation_sales',
  {
    id: id(),
    acquisitionStart: dateOnly('acquisition_start').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('vacation_sales_user_id_acquisition_start_key').on(
      table.userId,
      table.acquisitionStart
    ),
    foreignKey({
      name: 'vacation_sales_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

export const userGroups = pgTable(
  'user_groups',
  {
    id: id(),
    name: text('name').notNull(),
    parentId: text('parent_id'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    // The filters and the rules show the name alone, so it is unique across the whole company
    uniqueIndex('user_groups_company_id_name_key').on(
      table.companyId,
      sql`lower(${table.name})`
    ),
    index('user_groups_company_id_idx').on(table.companyId),
    index('user_groups_parent_id_idx').on(table.parentId),
    foreignKey({
      name: 'user_groups_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'user_groups_parent_id_fkey',
      columns: [table.parentId],
      foreignColumns: [table.id]
    }).onDelete('restrict')
  ]
)

export const userGroupMembers = pgTable(
  'user_group_members',
  {
    id: id(),
    groupId: text('group_id').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('user_group_members_group_id_user_id_key').on(
      table.groupId,
      table.userId
    ),
    index('user_group_members_user_id_idx').on(table.userId),
    foreignKey({
      name: 'user_group_members_group_id_fkey',
      columns: [table.groupId],
      foreignColumns: [userGroups.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'user_group_members_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

export const jobFunctions = pgTable(
  'job_functions',
  {
    id: id(),
    name: text('name').notNull(),
    description: text('description'),
    level: integer('level').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    // The payroll position finds its function by name, so a case difference doesn't make a new one
    uniqueIndex('job_functions_company_id_name_key').on(
      table.companyId,
      sql`lower(${table.name})`
    ),
    index('job_functions_company_id_idx').on(table.companyId),
    check('job_functions_level_check', sql`${table.level} >= 1`),
    foreignKey({
      name: 'job_functions_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

export const userJobFunctions = pgTable(
  'user_job_functions',
  {
    id: id(),
    active: boolean('active').notNull().default(true),
    jobFunctionId: text('job_function_id').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('user_job_functions_user_id_job_function_id_key').on(
      table.userId,
      table.jobFunctionId
    ),
    index('user_job_functions_job_function_id_idx').on(table.jobFunctionId),
    foreignKey({
      name: 'user_job_functions_job_function_id_fkey',
      columns: [table.jobFunctionId],
      foreignColumns: [jobFunctions.id]
    }).onDelete('restrict'),
    foreignKey({
      name: 'user_job_functions_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// Only the dismissals are saved: the pending items are computed from the current data, so a fixed
// case leaves the list by itself (#124)
export const pendingItemDismissals = pgTable(
  'pending_item_dismissals',
  {
    id: id(),
    key: text('key').notNull(),
    companyId: text('company_id').notNull(),
    dismissedById: text('dismissed_by_id'),
    ...timestamps()
  },
  (table) => [
    unique('pending_item_dismissals_company_id_key_key').on(
      table.companyId,
      table.key
    ),
    foreignKey({
      name: 'pending_item_dismissals_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'pending_item_dismissals_dismissed_by_id_fkey',
      columns: [table.dismissedById],
      foreignColumns: [authUsers.id]
    }).onDelete('set null')
  ]
)

// The rules only generate day adjustments (origin `rule`), so the schedule itself never changes (#110)
export const restRules = pgTable(
  'rest_rules',
  {
    id: id(),
    name: text('name').notNull(),
    windowStartDay: integer('window_start_day').notNull(),
    windowEndDay: integer('window_end_day').notNull(),
    distances: integer('distances').array().notNull(),
    blockedWeekdays: integer('blocked_weekdays').array().notNull().default([]),
    keptWeekdays: integer('kept_weekdays').array().notNull().default([]),
    targetChoice: text('target_choice').notNull().default('distance'),
    holidayRest: text('holiday_rest').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    uniqueIndex('rest_rules_company_id_name_key').on(
      table.companyId,
      sql`lower(${table.name})`
    ),
    index('rest_rules_company_id_idx').on(table.companyId),
    check(
      'rest_rules_window_check',
      sql`${table.windowStartDay} >= 1 and ${table.windowEndDay} <= 31 and ${table.windowStartDay} <= ${table.windowEndDay}`
    ),
    foreignKey({
      name: 'rest_rules_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// A pattern follows one rule only, so two windows never decide the same day off
export const restRuleShiftPatterns = pgTable(
  'rest_rule_shift_patterns',
  {
    id: id(),
    restRuleId: text('rest_rule_id').notNull(),
    shiftPatternId: text('shift_pattern_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('rest_rule_shift_patterns_shift_pattern_id_key').on(
      table.shiftPatternId
    ),
    index('rest_rule_shift_patterns_rest_rule_id_idx').on(table.restRuleId),
    foreignKey({
      name: 'rest_rule_shift_patterns_rest_rule_id_fkey',
      columns: [table.restRuleId],
      foreignColumns: [restRules.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'rest_rule_shift_patterns_shift_pattern_id_fkey',
      columns: [table.shiftPatternId],
      foreignColumns: [shiftPatterns.id]
    }).onDelete('cascade')
  ]
)

// A constraint without a row is off
export const restRuleExcludedUsers = pgTable(
  'rest_rule_excluded_users',
  {
    id: id(),
    restRuleId: text('rest_rule_id').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('rest_rule_excluded_users_rest_rule_id_user_id_key').on(
      table.restRuleId,
      table.userId
    ),
    index('rest_rule_excluded_users_user_id_idx').on(table.userId),
    foreignKey({
      name: 'rest_rule_excluded_users_rest_rule_id_fkey',
      columns: [table.restRuleId],
      foreignColumns: [restRules.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'rest_rule_excluded_users_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

export const restRuleConstraints = pgTable(
  'rest_rule_constraints',
  {
    id: id(),
    restRuleId: text('rest_rule_id').notNull(),
    constraint: text('constraint').notNull(),
    level: text('level').notNull(),
    position: integer('position'),
    ...timestamps()
  },
  (table) => [
    unique('rest_rule_constraints_rest_rule_id_constraint_key').on(
      table.restRuleId,
      table.constraint
    ),
    foreignKey({
      name: 'rest_rule_constraints_rest_rule_id_fkey',
      columns: [table.restRuleId],
      foreignColumns: [restRules.id]
    }).onDelete('cascade')
  ]
)

// The restrictions count the days off of every employee, whatever the rest rule, so they live apart from the rules (#118)
export const restRestrictions = pgTable(
  'rest_restrictions',
  {
    id: id(),
    kind: text('kind').notNull(),
    level: text('level').notNull(),
    maxOff: integer('max_off'),
    userGroupId: text('user_group_id'),
    userId: text('user_id'),
    weekdays: integer('weekdays').array().notNull().default([]),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('rest_restrictions_company_id_idx').on(table.companyId),
    unique('rest_restrictions_user_group_id_key').on(table.userGroupId),
    unique('rest_restrictions_user_id_key').on(table.userId),
    check(
      'rest_restrictions_kind_check',
      sql`(${table.kind} = 'together' and ${table.maxOff} >= 1 and ${table.userGroupId} is null and ${table.userId} is null)
        or (${table.kind} = 'group' and ${table.maxOff} >= 1 and ${table.userGroupId} is not null and ${table.userId} is null)
        or (${table.kind} = 'weekdays' and ${table.maxOff} is null and ${table.userGroupId} is null and ${table.userId} is not null and cardinality(${table.weekdays}) between 1 and 6)`
    ),
    foreignKey({
      name: 'rest_restrictions_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    // A group limit is a rule the company wrote, so removing the group must not drop it silently. No action
    // instead of restrict, which is checked at the end of the statement, so removing the company still cascades
    foreignKey({
      name: 'rest_restrictions_user_group_id_fkey',
      columns: [table.userGroupId],
      foreignColumns: [userGroups.id]
    }),
    foreignKey({
      name: 'rest_restrictions_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

export const restRestrictionUsers = pgTable(
  'rest_restriction_users',
  {
    id: id(),
    restrictionId: text('restriction_id').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('rest_restriction_users_restriction_id_user_id_key').on(
      table.restrictionId,
      table.userId
    ),
    index('rest_restriction_users_user_id_idx').on(table.userId),
    foreignKey({
      name: 'rest_restriction_users_restriction_id_fkey',
      columns: [table.restrictionId],
      foreignColumns: [restRestrictions.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'rest_restriction_users_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade')
  ]
)

// The ICP-Brasil certificate that signs the AEJ (Portaria 671, arts. 86 and 88), one per company
export const signingCertificates = pgTable(
  'signing_certificates',
  {
    id: id(),
    pfx: bytea('pfx').notNull(),
    password: text('password').notNull(),
    holderName: text('holder_name').notNull(),
    holderDocument: text('holder_document').notNull(),
    validFrom: datetime('valid_from').notNull(),
    validUntil: datetime('valid_until').notNull(),
    // The AEJ names the developer's email, which the certificate doesn't hold (Anexo VI, record 08)
    email: text('email').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('signing_certificates_company_id_key').on(table.companyId),
    foreignKey({
      name: 'signing_certificates_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// The AFD of the device keeps the punches of a discarded employee, so the synchronization skips the ones
// up to `until_nsr` instead of saving them again as a former employee (#170). Only the PIS and the CPF stay,
// which the AFD identifies them by (#340), with a row per device, since the NSR restarts on each one (#208)
export const recordDiscards = pgTable(
  'record_discards',
  {
    id: id(),
    pis: text('pis'),
    cpf: text('cpf'),
    deviceId: text('device_id'),
    untilNsr: integer('until_nsr'),
    companyId: text('company_id').notNull(),
    discardedById: text('discarded_by_id'),
    ...timestamps()
  },
  (table) => [
    unique('record_discards_company_id_pis_cpf_device_id_key')
      .on(table.companyId, table.pis, table.cpf, table.deviceId)
      .nullsNotDistinct(),
    foreignKey({
      name: 'record_discards_device_id_fkey',
      columns: [table.deviceId],
      foreignColumns: [devices.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'record_discards_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'record_discards_discarded_by_id_fkey',
      columns: [table.discardedById],
      foreignColumns: [authUsers.id]
    }).onDelete('set null')
  ]
)

// The agent at the store authenticates with this token, which names the company, so only its hash is
// saved (#196)
export const synchronizationTokens = pgTable(
  'synchronization_tokens',
  {
    id: id(),
    tokenHash: text('token_hash').notNull(),
    companyId: text('company_id').notNull(),
    createdById: text('created_by_id'),
    // The page shows whether the agent ever reached the app, which a wrong address hides otherwise (#309)
    lastUsedAt: datetime('last_used_at'),
    ...timestamps()
  },
  (table) => [
    unique('synchronization_tokens_company_id_key').on(table.companyId),
    unique('synchronization_tokens_token_hash_key').on(table.tokenHash),
    foreignKey({
      name: 'synchronization_tokens_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'synchronization_tokens_created_by_id_fkey',
      columns: [table.createdById],
      foreignColumns: [authUsers.id]
    }).onDelete('set null')
  ]
)

// Each run of the synchronization with the device, which a `running` row also locks: two of the same
// company never run at the same time (#196)
export const synchronizations = pgTable(
  'synchronizations',
  {
    id: id(),
    origin: text('origin').notNull(),
    status: text('status').notNull().default('running'),
    finishedAt: datetime('finished_at'),
    firstNsr: integer('first_nsr'),
    lastNsr: integer('last_nsr'),
    savedRecords: integer('saved_records').notNull().default(0),
    errorMessage: text('error_message'),
    errorAction: text('error_action'),
    requestId: text('request_id'),
    periodStart: dateOnly('period_start'),
    periodEnd: dateOnly('period_end'),
    // The device the run reads, or the one the editor confirmed for an AFD file (#208). A run before #346 that
    // failed before reaching the device has none
    deviceId: text('device_id'),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    foreignKey({
      name: 'synchronizations_device_id_fkey',
      columns: [table.deviceId],
      foreignColumns: [devices.id]
    }).onDelete('set null'),
    uniqueIndex('synchronizations_company_id_running_key')
      .on(table.companyId)
      .where(sql`${table.status} = 'running'`),
    // A request for several devices has a run for each (#346)
    uniqueIndex('synchronizations_company_id_request_id_device_id_key').on(
      table.companyId,
      table.requestId,
      table.deviceId
    ),
    index('synchronizations_company_id_created_at_idx').on(
      table.companyId,
      table.createdAt
    ),
    foreignKey({
      name: 'synchronizations_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// What the editors ask the device through the synchronization agent, which only reaches the device at the
// store (#231). The documents of a removal are copied when it is asked, and a registration reads the employee when
// the agent runs it. The discard of the employee (#170) takes their commands with the documents. The requester's
// name is copied, since the member may leave
export const deviceCommands = pgTable(
  'device_commands',
  {
    id: id(),
    kind: text('kind').notNull(),
    status: text('status').notNull().default('pending'),
    userId: text('user_id'),
    pis: text('pis'),
    cpf: text('cpf'),
    // A request for several devices is a command for each (#346)
    deviceId: text('device_id'),
    // What a `save-company` sent, read when the agent took it, which becomes the device's copy once it
    // succeeds (#270)
    company: jsonb('company').$type<{
      name: string
      address: string
      cpf: string
      tipoDoc: number
      cpfCnpj: string
      cei: string
    }>(),
    startedAt: datetime('started_at'),
    finishedAt: datetime('finished_at'),
    errorMessage: text('error_message'),
    errorAction: text('error_action'),
    // Without Ably the server runs the commands itself, which would pass for an agent that works (#309)
    executedBy: text('executed_by').$type<'agent' | 'server'>(),
    requestedById: text('requested_by_id'),
    requestedByName: text('requested_by_name').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    index('device_commands_company_id_status_idx').on(
      table.companyId,
      table.status
    ),
    index('device_commands_company_id_user_id_created_at_idx').on(
      table.companyId,
      table.userId,
      table.createdAt
    ),
    foreignKey({
      name: 'device_commands_device_id_fkey',
      columns: [table.deviceId],
      foreignColumns: [devices.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'device_commands_user_id_fkey',
      columns: [table.userId],
      foreignColumns: [users.id]
    }).onDelete('cascade'),
    foreignKey({
      name: 'device_commands_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)

// The code of each total of the accounting report in the payroll system, so the export names the event the
// payroll imports (#230). The overtime and the night hours have a code per percentage
export const payrollEventCodes = pgTable(
  'payroll_event_codes',
  {
    id: id(),
    event: text('event').notNull(),
    percentage: integer('percentage'),
    code: text('code').notNull(),
    companyId: text('company_id').notNull(),
    ...timestamps()
  },
  (table) => [
    unique('payroll_event_codes_company_id_event_percentage_key')
      .on(table.companyId, table.event, table.percentage)
      .nullsNotDistinct(),
    foreignKey({
      name: 'payroll_event_codes_company_id_fkey',
      columns: [table.companyId],
      foreignColumns: [companies.id]
    }).onDelete('cascade')
  ]
)
