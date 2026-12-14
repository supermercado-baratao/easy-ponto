import { requireEditor } from '@/entry/session'
import type { Company, OvertimeBand } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import { synchronizationModel } from '@/models/synchronization/model'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'

import {
  getAgentState,
  getSectionSummaries,
  type TSectionSummary
} from './_components/utils'

type TSettingsOverviewData = {
  company: Company
  overtimeBands: OvertimeBand[]
  summaries: TSectionSummary[]
}

export const getSettingsOverviewData =
  async (): Promise<TSettingsOverviewData> => {
    const {
      company: { deviceCredentials, ...company }
    } = await requireEditor()
    const [
      { journeyRules, overtimeBands },
      regimeVersions,
      certificate,
      token,
      status
    ] = await Promise.all([
      journeyRulesModel.findByCompanyId(company.id),
      journeyRegimeModel.findManyByCompanyId(company.id),
      signingCertificateModel.findSummary({ companyId: company.id }),
      synchronizationTokenModel.findSummary(company.id),
      deviceCredentials ? synchronizationModel.findStatus(company.id) : null
    ])
    const now = new Date()
    return {
      company,
      overtimeBands,
      summaries: getSectionSummaries({
        company,
        certificate,
        agentState:
          deviceCredentials && status
            ? getAgentState({
                hasToken: !!token,
                status,
                since: deviceCredentials.createdAt,
                now
              })
            : null,
        status,
        journeyRules,
        overtimeBands,
        regimeVersions,
        today: wallClockNow().format('YYYY-MM-DD'),
        now
      })
    }
  }
