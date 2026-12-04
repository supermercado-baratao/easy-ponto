'use server'

import { refresh } from 'next/cache'

import {
  getTimeSheetFileName,
  renderTimeSheetPdf
} from '@/app/components/blocks/time-sheet-pdf/render-time-sheet'
import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { createZip } from '@/infra/zip'
import { recordRetentionModel } from '@/models/record-retention/model'
import { timeSheetModel } from '@/models/time-sheet/model'

import type { TDiscardRecordsState, TExportRecordsState } from './types'

// Only the editor discards, so only they export what is about to be discarded
export const exportRecords = async (
  _state: TExportRecordsState,
  formData: FormData
): Promise<TExportRecordsState> => {
  const { company } = await requireEditor()
  return await handleAction(async () => {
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
  })
}

export const discardRecords = async (
  _state: TDiscardRecordsState,
  formData: FormData
): Promise<TDiscardRecordsState> => {
  const { company, user } = await requireEditor()
  const result = await handleAction(async () => {
    await recordRetentionModel.discard({
      companyId: company.id,
      userId: formData.get('id') as string,
      discardedById: user.id
    })
    return null
  })
  if (result.success) refresh()
  return result
}
