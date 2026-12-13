import {
  getTimeSheetFileName,
  renderTimeSheetPdf
} from '@/app/components/blocks/time-sheet-pdf/render-time-sheet'
import { handleDownload } from '@/entry/download'
import { requireCompany } from '@/entry/session'
import { timeSheetModel } from '@/models/time-sheet/model'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'

import { getPeriod } from '../utils'

// Reading the time sheet edits nothing, so the viewer downloads it too
export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireCompany,
    async ({ company }, formData) => {
      const sheet = await timeSheetModel.find({
        companyId: company.id,
        userId: formData.get('funcionario')?.toString() || undefined,
        ...getPeriod(formData)
      })
      return {
        fileName: getTimeSheetFileName(sheet),
        type: 'application/pdf',
        content: new Uint8Array(
          await renderTimeSheetPdf(
            sheet,
            await timeSheetSignatureModel.findSignedInSheet(company.id, sheet)
          )
        )
      }
    }
  )
}
