import {
  getTimeSheetFileName,
  renderTimeSheetPdf
} from '@/app/components/blocks/time-sheet-pdf/render-time-sheet'
import { handleDownload } from '@/entry/download'
import { requireEditor } from '@/entry/session'
import { createZip } from '@/infra/zip'
import { recordRetentionModel } from '@/models/record-retention/model'
import { timeSheetModel } from '@/models/time-sheet/model'

// Only the editor discards, so only they export what is about to be discarded
export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireEditor,
    async ({ company }, formData) => {
      const userId = formData.get('id') as string
      const periods = await recordRetentionModel.findExportPeriods({
        companyId: company.id,
        userId
      })
      if (periods.length === 0) return null
      const files = []
      for (const period of periods) {
        const sheet = await timeSheetModel.find({
          companyId: company.id,
          userId,
          ...period
        })
        files.push({
          name: getTimeSheetFileName(sheet),
          content: await renderTimeSheetPdf(sheet)
        })
      }
      return {
        fileName: files[0].name.replace(
          /_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/,
          '.zip'
        ),
        type: 'application/zip',
        content: new Uint8Array(createZip(files))
      }
    }
  )
}
