import { defineRelations } from 'drizzle-orm'

import * as schema from './schema'

export const relations = defineRelations(schema, (r) => ({
  companies: {
    deviceCredentials: r.one.devicesCredentials({
      from: r.companies.deviceCredentialsId,
      to: r.devicesCredentials.id
    }),
    journeyRules: r.one.journeyRules({
      from: r.companies.id,
      to: r.journeyRules.companyId
    }),
    overtimeBands: r.many.overtimeBands({
      from: r.companies.id,
      to: r.overtimeBands.companyId
    })
  },
  members: {
    company: r.one.companies({
      from: r.members.organizationId,
      to: r.companies.id,
      optional: false
    }),
    user: r.one.authUsers({
      from: r.members.userId,
      to: r.authUsers.id,
      optional: false
    })
  },
  shiftPatterns: {
    versions: r.many.shiftPatternVersions({
      from: r.shiftPatterns.id,
      to: r.shiftPatternVersions.shiftPatternId
    })
  },
  shiftPatternVersions: {
    shiftPattern: r.one.shiftPatterns({
      from: r.shiftPatternVersions.shiftPatternId,
      to: r.shiftPatterns.id,
      optional: false
    }),
    days: r.many.shiftPatternVersionDays({
      from: r.shiftPatternVersions.id,
      to: r.shiftPatternVersionDays.versionId
    }),
    periods: r.many.shiftPatternPeriods({
      from: r.shiftPatternVersions.id,
      to: r.shiftPatternPeriods.versionId
    }),
    variantDays: r.many.shiftPatternVariantDays({
      from: r.shiftPatternVersions.id,
      to: r.shiftPatternVariantDays.versionId
    })
  },
  restRules: {
    shiftPatterns: r.many.restRuleShiftPatterns({
      from: r.restRules.id,
      to: r.restRuleShiftPatterns.restRuleId
    }),
    constraints: r.many.restRuleConstraints({
      from: r.restRules.id,
      to: r.restRuleConstraints.restRuleId
    }),
    excludedUsers: r.many.restRuleExcludedUsers({
      from: r.restRules.id,
      to: r.restRuleExcludedUsers.restRuleId
    })
  },
  restRuleExcludedUsers: {
    user: r.one.users({
      from: r.restRuleExcludedUsers.userId,
      to: r.users.id,
      optional: false
    })
  },
  restRestrictions: {
    users: r.many.restRestrictionUsers({
      from: r.restRestrictions.id,
      to: r.restRestrictionUsers.restrictionId
    }),
    group: r.one.userGroups({
      from: r.restRestrictions.userGroupId,
      to: r.userGroups.id
    }),
    user: r.one.users({
      from: r.restRestrictions.userId,
      to: r.users.id
    })
  },
  restRestrictionUsers: {
    user: r.one.users({
      from: r.restRestrictionUsers.userId,
      to: r.users.id,
      optional: false
    })
  },
  shiftAssignments: {
    shiftPattern: r.one.shiftPatterns({
      from: r.shiftAssignments.shiftPatternId,
      to: r.shiftPatterns.id,
      optional: false
    }),
    stages: r.many.shiftAssignmentStages({
      from: r.shiftAssignments.id,
      to: r.shiftAssignmentStages.assignmentId
    })
  },
  shiftPatternPeriods: {
    months: r.many.shiftPatternPeriodMonths({
      from: r.shiftPatternPeriods.id,
      to: r.shiftPatternPeriodMonths.periodId
    })
  },
  employeeRequests: {
    user: r.one.users({
      from: r.employeeRequests.userId,
      to: r.users.id,
      optional: false
    }),
    justificationType: r.one.justificationTypes({
      from: r.employeeRequests.justificationTypeId,
      to: r.justificationTypes.id
    })
  },
  timeSheetSignatureRequests: {
    user: r.one.users({
      from: r.timeSheetSignatureRequests.userId,
      to: r.users.id,
      optional: false
    }),
    signatures: r.many.timeSheetSignatures({
      from: r.timeSheetSignatureRequests.id,
      to: r.timeSheetSignatures.requestId
    })
  },
  justifications: {
    type: r.one.justificationTypes({
      from: r.justifications.typeId,
      to: r.justificationTypes.id,
      optional: false
    })
  },
  vacationPeriods: {
    justification: r.one.justifications({
      from: r.vacationPeriods.justificationId,
      to: r.justifications.id
    }),
    user: r.one.users({
      from: r.vacationPeriods.userId,
      to: r.users.id,
      optional: false
    })
  },
  collectiveVacations: {
    group: r.one.userGroups({
      from: r.collectiveVacations.groupId,
      to: r.userGroups.id
    }),
    users: r.many.collectiveVacationUsers({
      from: r.collectiveVacations.id,
      to: r.collectiveVacationUsers.collectiveVacationId
    }),
    periods: r.many.vacationPeriods({
      from: r.collectiveVacations.id,
      to: r.vacationPeriods.collectiveVacationId
    })
  },
  collectiveVacationUsers: {
    collectiveVacation: r.one.collectiveVacations({
      from: r.collectiveVacationUsers.collectiveVacationId,
      to: r.collectiveVacations.id,
      optional: false
    }),
    leaveJustification: r.one.justifications({
      from: r.collectiveVacationUsers.leaveJustificationId,
      to: r.justifications.id
    })
  },
  hoursBankClosings: {
    balances: r.many.hoursBankBalances({
      from: r.hoursBankClosings.id,
      to: r.hoursBankBalances.closingId
    })
  },
  userGroupMembers: {
    group: r.one.userGroups({
      from: r.userGroupMembers.groupId,
      to: r.userGroups.id,
      optional: false
    })
  },
  userJobFunctions: {
    jobFunction: r.one.jobFunctions({
      from: r.userJobFunctions.jobFunctionId,
      to: r.jobFunctions.id,
      optional: false
    })
  },
  pendingItemDismissals: {
    dismissedBy: r.one.authUsers({
      from: r.pendingItemDismissals.dismissedById,
      to: r.authUsers.id
    })
  },
  hoursBankBalances: {
    user: r.one.users({
      from: r.hoursBankBalances.userId,
      to: r.users.id,
      optional: false
    })
  },
  hoursBankTerminations: {
    user: r.one.users({
      from: r.hoursBankTerminations.userId,
      to: r.users.id,
      optional: false
    })
  }
}))
