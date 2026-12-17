import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { GuideLink } from '@/app/components/ui/custom/guide-link'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { SETTINGS_PATHS } from '@/app/utils/settings'
import { toWallClock } from '@/infra/dayjs'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'

import { TimeSheetForm } from './time-sheet-form/time-sheet-form'

const AEJ_ISSUE_ID = 'aej-issue'

const SettingsLink = () => (
  <Link
    href={SETTINGS_PATHS.company}
    className="text-foreground underline underline-offset-4"
  >
    Configurações
  </Link>
)

const getAejIssue = ({
  certificate,
  certificateExpired
}: {
  certificate: TSigningCertificateSummary | null
  certificateExpired: boolean
}): string | null => {
  if (!certificate) {
    return 'Para gerar o AEJ, a empresa precisa de um certificado digital A1 (e-CPF ou e-CNPJ da ICP-Brasil), que assina o arquivo.'
  }
  if (certificateExpired) {
    return `O certificado digital venceu em ${toWallClock(certificate.validUntil).format('DD/MM/YYYY')}. Para gerar o AEJ, envie o certificado renovado.`
  }
  return null
}

export const MainContent = ({
  users,
  period,
  certificate,
  certificateExpired,
  hasSerialNumber,
  canEdit
}: {
  users: { id: string; name: string; inactive: boolean }[]
  period: TPunchRecordPeriod
  certificate: TSigningCertificateSummary | null
  certificateExpired: boolean
  hasSerialNumber: boolean
  canEdit: boolean
}) => {
  const aejIssue = getAejIssue({ certificate, certificateExpired })

  return (
    <>
      <Header title="Espelho de Ponto">
        <GuideLink guide="timeSheet" variant="button" iconOnlyOnPhones>
          Sobre o Espelho de Ponto e o AEJ
        </GuideLink>
      </Header>
      <_MainContent className="flex flex-col gap-4">
        {aejIssue && (
          <Alert variant="warning" role="status" className="max-w-2xl">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>O AEJ ainda não pode ser gerado</AlertTitle>
            <AlertDescription>
              <p>
                <span id={AEJ_ISSUE_ID}>{aejIssue}</span>
                {canEdit && (
                  <>
                    {' '}
                    Envie o certificado em <SettingsLink />.
                  </>
                )}{' '}
                Saiba mais no{' '}
                <GuideLink guide="timeSheet">
                  guia do Espelho de Ponto e do AEJ
                </GuideLink>
                .
              </p>
            </AlertDescription>
          </Alert>
        )}
        {!hasSerialNumber && (
          <Alert variant="warning" role="status" className="max-w-2xl">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>
              O número de fabricação do relógio não foi lido
            </AlertTitle>
            <AlertDescription>
              <p>
                O AEJ identifica o relógio de cada batida pelo número de
                fabricação, que o agente de sincronização lê na primeira
                sincronização de cada relógio.
              </p>
            </AlertDescription>
          </Alert>
        )}
        <TimeSheetForm
          users={users}
          period={period}
          aejIssueId={aejIssue ? AEJ_ISSUE_ID : null}
        />
      </_MainContent>
    </>
  )
}
