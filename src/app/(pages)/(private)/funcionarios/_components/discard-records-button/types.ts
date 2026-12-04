import type { TDownload } from '@/app/utils/download'
import type { TActionState } from '@/entry/action'

export type TExportRecordsState = TActionState<TDownload | null>

export type TDiscardRecordsState = TActionState<never>
