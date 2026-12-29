import { Header } from '@/app/components/blocks/header'
import { YearNavigation } from '@/app/components/blocks/year-navigation'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'

import { HolidaySheet } from './holiday-sheet/holiday-sheet'
import { HolidaysTable } from './holidays-table'
import { NationalHolidaysButton } from './national-holidays-button/national-holidays-button'
import type { THolidayRow, TScheduleRequest, TTeamOptions } from './types'

export const MainContent = ({
  year,
  holidays,
  team,
  scheduleRequest
}: {
  year: number
  holidays: THolidayRow[]
  team: TTeamOptions | null
  scheduleRequest: TScheduleRequest | null
}) => (
  <>
    <Header title="Feriados">
      {team && (
        <HolidaySheet
          year={year}
          defaultValues={{ date: `${year}-01-01`, recurrence: 'once' }}
        />
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <YearNavigation year={year} path="/feriados" />
        {team && <NationalHolidaysButton />}
      </div>
      {holidays.length > 0 ? (
        <HolidaysTable
          year={year}
          holidays={holidays}
          team={team}
          scheduleRequest={scheduleRequest}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Nenhum feriado cadastrado em {year}
        </p>
      )}
    </_MainContent>
  </>
)
