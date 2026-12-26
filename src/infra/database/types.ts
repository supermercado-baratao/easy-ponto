import type * as schema from './schema'

export type AuditEvent = typeof schema.auditEvents.$inferSelect
export type AuthUser = typeof schema.authUsers.$inferSelect
export type Company = typeof schema.companies.$inferSelect
export type Device = typeof schema.devices.$inferSelect
export type DeviceCredentials = typeof schema.devicesCredentials.$inferSelect
export type DeviceSession = typeof schema.devicesSessions.$inferSelect
export type Holiday = typeof schema.holidays.$inferSelect
export type HoursBankAdjustment =
  typeof schema.hoursBankAdjustments.$inferSelect
export type HoursBankPayment = typeof schema.hoursBankPayments.$inferSelect
export type HoursBankBalance = typeof schema.hoursBankBalances.$inferSelect
export type HoursBankClosing = typeof schema.hoursBankClosings.$inferSelect
export type HoursBankTermination =
  typeof schema.hoursBankTerminations.$inferSelect
export type EmployeeRequest = typeof schema.employeeRequests.$inferSelect
export type JobFunction = typeof schema.jobFunctions.$inferSelect
export type JourneyRegimeVersion =
  typeof schema.journeyRegimeVersions.$inferSelect
export type JourneyRules = typeof schema.journeyRules.$inferSelect
export type Justification = typeof schema.justifications.$inferSelect
export type JustificationType = typeof schema.justificationTypes.$inferSelect
export type JustificationCodeMapping =
  typeof schema.justificationCodeMappings.$inferSelect
export type Member = typeof schema.members.$inferSelect
export type OvertimeBand = typeof schema.overtimeBands.$inferSelect
export type PendingItemDismissal =
  typeof schema.pendingItemDismissals.$inferSelect
export type PunchRecord = typeof schema.punchRecords.$inferSelect
export type PunchRecordEvent = typeof schema.punchRecordEvents.$inferSelect
export type PunchReason = typeof schema.punchReasons.$inferSelect
export type PunchReasonMapping = typeof schema.punchReasonMappings.$inferSelect
export type RecordDiscard = typeof schema.recordDiscards.$inferSelect
export type RestRestriction = typeof schema.restRestrictions.$inferSelect
export type RestRestrictionUser =
  typeof schema.restRestrictionUsers.$inferSelect
export type RestRule = typeof schema.restRules.$inferSelect
export type RestRuleConstraint = typeof schema.restRuleConstraints.$inferSelect
export type RestRuleExcludedUser =
  typeof schema.restRuleExcludedUsers.$inferSelect
export type RestRuleShiftPattern =
  typeof schema.restRuleShiftPatterns.$inferSelect
export type SigningCertificate = typeof schema.signingCertificates.$inferSelect
export type ShiftPattern = typeof schema.shiftPatterns.$inferSelect
export type ShiftPatternVersion =
  typeof schema.shiftPatternVersions.$inferSelect
export type ShiftPatternVersionDay =
  typeof schema.shiftPatternVersionDays.$inferSelect
export type ShiftPatternPeriod = typeof schema.shiftPatternPeriods.$inferSelect
export type ShiftPatternPeriodMonth =
  typeof schema.shiftPatternPeriodMonths.$inferSelect
export type ShiftPatternVariantDay =
  typeof schema.shiftPatternVariantDays.$inferSelect
export type ShiftAssignmentStage =
  typeof schema.shiftAssignmentStages.$inferSelect
export type ShiftAdjustment = typeof schema.shiftAdjustments.$inferSelect
export type Synchronization = typeof schema.synchronizations.$inferSelect

export type DeviceCommand = typeof schema.deviceCommands.$inferSelect
export type TimeSheetSignature = typeof schema.timeSheetSignatures.$inferSelect
export type TimeSheetSignatureRequest =
  typeof schema.timeSheetSignatureRequests.$inferSelect
export type SynchronizationToken =
  typeof schema.synchronizationTokens.$inferSelect

export type UngrantedBreak = typeof schema.ungrantedBreaks.$inferSelect

export type ScheduleAcceptance = typeof schema.scheduleAcceptances.$inferSelect

export type ExceptionAbsence = typeof schema.exceptionAbsences.$inferSelect
export type SalaryAbsence = typeof schema.salaryAbsences.$inferSelect
export type ShiftAssignment = typeof schema.shiftAssignments.$inferSelect
export type NursingBreakPeriod = typeof schema.nursingBreakPeriods.$inferSelect
export type StandbyPeriod = typeof schema.standbyPeriods.$inferSelect
export type User = typeof schema.users.$inferSelect
export type UserEmployment = typeof schema.userEmployments.$inferSelect
export type UserGroup = typeof schema.userGroups.$inferSelect
export type UserGroupMember = typeof schema.userGroupMembers.$inferSelect
export type UserJobFunction = typeof schema.userJobFunctions.$inferSelect
export type CollectiveVacation = typeof schema.collectiveVacations.$inferSelect
export type CollectiveVacationUser =
  typeof schema.collectiveVacationUsers.$inferSelect
export type VacationPeriod = typeof schema.vacationPeriods.$inferSelect

export type VacationSale = typeof schema.vacationSales.$inferSelect
export type PayrollEventCode = typeof schema.payrollEventCodes.$inferSelect

type TAutomaticFields = 'id' | 'createdAt' | 'updatedAt'

export type TInputData<T> = T extends readonly (infer U)[]
  ? Omit<U, TAutomaticFields>[]
  : Omit<T, TAutomaticFields>

// The columns have a default or are only edited in /funcionarios, so the device and the report imports
// don't need to send them
export type TUserInputData = Omit<
  TInputData<User>,
  | 'payrollPositionActive'
  | 'sex'
  | 'dismissalDate'
  | 'dismissalReason'
  | 'contractType'
  | 'untrackedReason'
  | 'contractVariant'
  | 'contractWeeklyMinutes'
  | 'birthDate'
  | 'paidBreakExempt'
  | 'onDevice'
> &
  Partial<
    Pick<
      User,
      | 'payrollPositionActive'
      | 'sex'
      | 'dismissalDate'
      | 'dismissalReason'
      | 'contractType'
      | 'untrackedReason'
      | 'contractVariant'
      | 'contractWeeklyMinutes'
      | 'birthDate'
      | 'paidBreakExempt'
      | 'onDevice'
    >
  >

export type TCompanyWithDeviceCredentials = Company & {
  deviceCredentials: DeviceCredentials | null
}

export type TMemberWithCompany = Member & {
  company: TCompanyWithDeviceCredentials
}

export type TMemberWithUser = Member & {
  user: AuthUser
}

export type TShiftPatternPeriodWithMonths = ShiftPatternPeriod & {
  months: ShiftPatternPeriodMonth[]
}

export type TShiftPatternVersionWithDays = ShiftPatternVersion & {
  days: ShiftPatternVersionDay[]
  periods: TShiftPatternPeriodWithMonths[]
  variantDays: ShiftPatternVariantDay[]
}

export type TShiftPatternWithVersions = ShiftPattern & {
  versions: TShiftPatternVersionWithDays[]
}

export type TShiftAssignmentWithStages = ShiftAssignment & {
  stages: ShiftAssignmentStage[]
}

export type TShiftAssignmentWithPattern = TShiftAssignmentWithStages & {
  shiftPattern: TShiftPatternWithVersions
}

export type TJustificationWithType = Justification & {
  type: JustificationType
}

export type TVacationPeriodWithJustification = VacationPeriod & {
  justification: TJustificationWithType | null
}

export type TCollectiveVacationUserWithVacation = CollectiveVacationUser & {
  collectiveVacation: CollectiveVacation
}

export type TCollectiveVacationWithRelations = CollectiveVacation & {
  group: UserGroup | null
  users: (CollectiveVacationUser & {
    leaveJustification: Justification | null
  })[]
  periods: VacationPeriod[]
}

export type THoursBankClosingWithBalances = HoursBankClosing & {
  balances: (HoursBankBalance & { user: User })[]
}

export type TRestRuleWithRelations = RestRule & {
  shiftPatterns: RestRuleShiftPattern[]
  constraints: RestRuleConstraint[]
  excludedUsers: (RestRuleExcludedUser & { user: Pick<User, 'id' | 'name'> })[]
}

export type TRestRestrictionWithRelations = RestRestriction & {
  users: (RestRestrictionUser & { user: User })[]
  group: UserGroup | null
  user: User | null
}
