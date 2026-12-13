import { handleDownload } from '@/entry/download'
import { requireCompany } from '@/entry/session'
import { payrollExportModel } from '@/models/payroll-export/model'

import { getPeriod } from '../utils'

export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireCompany,
    async ({ company }, formData) => {
      const { period, extension, type, content } =
        await payrollExportModel.generate({
          companyId: company.id,
          format: formData.get('formato')?.toString() ?? '',
          ...getPeriod(formData)
        })
      return {
        fileName: `exportacao-da-folha_${period.initialDate}_${period.finalDate}.${extension}`,
        type,
        content
      }
    }
  )
}
