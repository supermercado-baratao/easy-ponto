import {
  getBankStatementFileName,
  renderBankStatementPdf
} from '@/app/components/blocks/time-sheet-pdf/render-time-sheet'
import { handleDownload } from '@/entry/download'
import { requireCompany } from '@/entry/session'
import { hoursBankModel } from '@/models/hours-bank/model'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'

import { getPeriod } from '../utils'

// Reading the statement edits nothing, so the viewer downloads it too
export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireCompany,
    async ({ company }, formData) => {
      const statement = await hoursBankModel.findStatement({
        companyId: company.id,
        userId: formData.get('funcionario')?.toString() || undefined,
        ...getPeriod(formData)
      })
      return {
        fileName: getBankStatementFileName(statement),
        type: 'application/pdf',
        content: new Uint8Array(
          await renderBankStatementPdf(
            statement,
            await timeSheetSignatureModel.findSignedInStatement(
              company.id,
              statement
            )
          )
        )
      }
    }
  )
}
