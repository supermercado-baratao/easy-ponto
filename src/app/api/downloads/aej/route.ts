import { handleDownload } from '@/entry/download'
import { requireCompany } from '@/entry/session'
import { createZip } from '@/infra/zip'
import { timeSheetModel } from '@/models/time-sheet/model'

import { getPeriod } from '../utils'

// Reading the AEJ edits nothing, so the viewer downloads it too
export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireCompany,
    async ({ company }, formData) => {
      const aej = await timeSheetModel.generateAej({
        companyId: company.id,
        ...getPeriod(formData)
      })
      return {
        fileName: aej.fileName.replace(/\.txt$/, '.zip'),
        type: 'application/zip',
        content: new Uint8Array(
          createZip([
            { name: aej.fileName, content: aej.content },
            { name: aej.signatureFileName, content: aej.signature }
          ])
        )
      }
    }
  )
}
