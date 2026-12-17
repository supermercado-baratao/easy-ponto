import { TriangleAlert } from 'lucide-react'

import { PayrollCodesSheet } from '@/app/(pages)/(private)/relatorio-da-contabilidade/_components/payroll-codes-sheet/payroll-codes-sheet'
import { Typography } from '@/app/components/ui/custom/typography'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { getPayrollEventLabel } from '@/app/utils/payroll-export'
import type {
  TPayrollEventCode,
  TPayrollExportIssues
} from '@/models/payroll-export/types'
import { hasExportIssues } from '@/models/payroll-export/utils'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import { PayrollExportForm } from './payroll-export-form'

const TITLE_ID = 'payroll-export-title'
const ISSUES_ID = 'payroll-export-issues'

const IssuesAlert = ({
  issues: { usersWithoutPayrollNumber, eventsWithoutCode },
  canEdit
}: {
  issues: TPayrollExportIssues
  canEdit: boolean
}) => (
  <Alert variant="warning" id={ISSUES_ID} role="status">
    <TriangleAlert aria-hidden="true" />
    <AlertTitle>A exportação não sai enquanto faltar algum dado</AlertTitle>
    <AlertDescription>
      <p>
        A folha identifica o funcionário pelo nº na folha e o evento pelo
        código, então um valor sem eles não chegaria à folha.
        {canEdit &&
          ' Informe o nº na folha no cadastro do funcionário e o código em "Códigos da folha".'}
      </p>
      {usersWithoutPayrollNumber.length > 0 && (
        <p>
          <strong>Sem nº na folha:</strong>{' '}
          {usersWithoutPayrollNumber.join(', ')}.
        </p>
      )}
      {eventsWithoutCode.length > 0 && (
        <p>
          <strong>Sem código:</strong>{' '}
          {eventsWithoutCode
            .map((payrollEvent) => getPayrollEventLabel(payrollEvent))
            .join(', ')}
          .
        </p>
      )}
    </AlertDescription>
  </Alert>
)

export const PayrollExportSection = ({
  period,
  codes,
  issues,
  canEdit
}: {
  period: TPunchRecordPeriod
  codes: TPayrollEventCode[]
  issues: TPayrollExportIssues
  canEdit: boolean
}) => (
  <section
    aria-labelledby={TITLE_ID}
    className="flex flex-col gap-3 print:hidden"
  >
    <Typography id={TITLE_ID} component="h2" variant="h6">
      Exportação para a folha
    </Typography>
    <p className="max-w-3xl text-sm text-muted-foreground">
      O arquivo tem uma linha por funcionário e evento do período: o nº da
      folha, o código do evento e a quantidade, com as horas em decimal (2h30 é
      2,5).
    </p>
    {hasExportIssues(issues) && (
      <IssuesAlert issues={issues} canEdit={canEdit} />
    )}
    <div className="flex flex-wrap gap-2">
      <PayrollExportForm
        period={period}
        issuesId={hasExportIssues(issues) ? ISSUES_ID : null}
      />
      {canEdit && <PayrollCodesSheet codes={codes} />}
    </div>
  </section>
)
