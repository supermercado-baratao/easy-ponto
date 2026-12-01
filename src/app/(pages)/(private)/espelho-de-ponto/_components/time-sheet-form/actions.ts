'use server'

import {
  getTimeSheetFileName,
  renderTimeSheetPdf
} from '@/app/components/blocks/time-sheet-pdf/render-time-sheet'
import { handleAction } from '@/entry/action'
import { requireCompany } from '@/entry/session'
import { createZip } from '@/infra/zip'
import { timeSheetModel } from '@/models/time-sheet/model'

import type { TDownloadState } from './types'

const getPeriod = (
  formData: FormData
): { initialDate?: string; finalDate?: string } => ({
  initialDate: formData.get('inicio')?.toString() || undefined,
  finalDate: formData.get('fim')?.toString() || undefined
})

// Reading the time sheet and the AEJ edits nothing, so the viewer downloads them too
export const downloadTimeSheet = async (
  _state: TDownloadState,
  formData: FormData
): Promise<TDownloadState> => {
  const { company } = await requireCompany()
  return await handleAction(async () => {
    const sheet = await timeSheetModel.find({
      companyId: company.id,
      userId: formData.get('funcionario')?.toString() || undefined,
      ...getPeriod(formData)
    })
    return {
      fileName: getTimeSheetFileName(sheet),
      type: 'application/pdf',
      content: new Uint8Array(await renderTimeSheetPdf(sheet))
    }
  })
}

export const downloadAej = async (
  _state: TDownloadState,
  formData: FormData
): Promise<TDownloadState> => {
  const { company } = await requireCompany()
  return await handleAction(async () => {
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
  })
}
