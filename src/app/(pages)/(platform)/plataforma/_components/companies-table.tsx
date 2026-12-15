import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { formatCnpj, formatCpf } from '@/app/utils/document'
import { formatSynchronizationTime } from '@/app/utils/synchronization'
import { toWallClock } from '@/infra/dayjs'
import type { TPlatformCompany } from '@/models/platform/types'

// The document type read from the device: 1 is a CNPJ, 0 a CPF
const CNPJ_DOCUMENT_TYPE = 1

const formatDocument = ({
  tipoDoc,
  cpfCnpj
}: Pick<TPlatformCompany, 'tipoDoc' | 'cpfCnpj'>): string => {
  if (!cpfCnpj) return '—'
  return tipoDoc === CNPJ_DOCUMENT_TYPE
    ? formatCnpj(cpfCnpj)
    : formatCpf(cpfCnpj)
}

export const CompaniesTable = ({
  companies
}: {
  companies: TPlatformCompany[]
}) => (
  <div className="@container">
    <div className="overflow-x-auto">
      <Table aria-label="Empresas">
        <TableHeader>
          <TableRow>
            <TableHead>Empresa</TableHead>
            <TableHead>CPF/CNPJ</TableHead>
            <TableHead>Proprietário</TableHead>
            <TableHead>Cadastrada em</TableHead>
            <TableHead>Última sincronização</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {companies.map((company) => (
            <TableRow key={company.id}>
              <TableHead scope="row" className="font-normal">
                {company.name}
              </TableHead>
              <TableCell>{formatDocument(company)}</TableCell>
              <TableCell>
                {company.ownerName ? (
                  <span className="grid leading-tight">
                    <span>{company.ownerName}</span>
                    <span className="text-xs text-muted-foreground">
                      {company.ownerEmail}
                    </span>
                  </span>
                ) : (
                  '—'
                )}
              </TableCell>
              <TableCell>
                {toWallClock(company.createdAt).format('DD/MM/YYYY')}
              </TableCell>
              <TableCell>
                {company.lastSynchronizedAt
                  ? formatSynchronizationTime(company.lastSynchronizedAt)
                  : 'Nunca'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  </div>
)
