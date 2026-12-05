import { downloadText, toFileName } from '../../common/utils/download'
import type { PublicSettings } from '../../settings/settings.types'
import type { CohortSettings } from '../schedule.types'
import { resolveSlotTime } from '../schedule.utils'
import { partForWeek } from '../schedule.calendar'
import { DAY_KEYS, type DayKey, type SlotKey } from '../schedule.constants'

/** Մեկ կրկնվող իրադարձություն (դաս կամ դասի մաս)։ */
export interface CalendarLesson {
  uid: string
  day: DayKey
  slot: SlotKey
  partIndex: number
  partsCount: number
  summary: string
  description: string
  location: string
}

const pad = (value: number) => String(value).padStart(2, '0')

const formatDate = (date: Date) => `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`

const toMinutes = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return hours * 60 + minutes
}

const minutesToTime = (total: number) => `${pad(Math.floor(total / 60))}${pad(total % 60)}00`

/** RFC 5545. ստորակետը, կետ-ստորակետը և նոր տողը պետք է escape արվեն։ */
const escapeText = (value: string) => value.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n')

const resolveSemesterMonday = (settings: PublicSettings): Date => {
  const base = settings.semesterStartDate ? new Date(`${settings.semesterStartDate}T00:00:00`) : new Date()
  const monday = new Date(base)
  monday.setDate(base.getDate() - ((base.getDay() + 6) % 7))
  return monday
}

/**
 * Ստեղծում է .ics ֆայլ (Google / Apple / Outlook օրացույցների համար)։ «Համարիչ» և
 * «Հայտարար» մասերը հերթափոխվում են շաբաթներով (ինչպես պաշտոնական ձևում), ուստի
 * բաժանված դասը գրվում է առանձին իրադարձություններով, այլ ոչ թե մեկ շաբաթականով։
 * Ժամերը վերցվում են կուրսի պլանից, եթե այն տրված է։
 */
export const buildIcsCalendar = (
  lessons: CalendarLesson[],
  settings: PublicSettings,
  calendarName: string,
  cohortSettings?: CohortSettings,
): string => {
  const monday = resolveSemesterMonday(settings)
  const weeks = Math.max(1, Math.min(settings.weeksCount || 16, 52))
  // TODO(հեռակա): CohortSettings-ը սեանսների ամսաթվեր չի պահում, ուստի հեռակա կուրսը
  // նույնպես կրկնվում է շաբաթական՝ semesterStartDate-ից weeksCount շաբաթ։ Եթե մոդելում
  // ավելանան շաբաթական ամսաթվեր, այստեղ պետք է թողարկել հենց դրանք։
  const stamp = `${formatDate(new Date())}T000000Z`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ASUE//Academic Schedule//HY',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ]

  const pushEvent = (
    lesson: CalendarLesson,
    week: number,
    startMinutes: number,
    endMinutes: number,
    recurrence: boolean,
  ) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + (week - 1) * 7 + DAY_KEYS.indexOf(lesson.day))
    const uid = recurrence ? lesson.uid : `${lesson.uid}-w${week}`
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}@asue-schedule`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatDate(date)}T${minutesToTime(startMinutes)}`,
      `DTEND:${formatDate(date)}T${minutesToTime(endMinutes)}`,
      ...(recurrence ? [`RRULE:FREQ=WEEKLY;COUNT=${weeks}`] : []),
      `SUMMARY:${escapeText(lesson.summary)}`,
      `DESCRIPTION:${escapeText(lesson.description)}`,
      `LOCATION:${escapeText(lesson.location)}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT15M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(`Դասի հիշեցում՝ ${lesson.summary}`)}`,
      'END:VALARM',
      'END:VEVENT',
    )
  }

  for (const lesson of lessons) {
    const slotTime = cohortSettings ? resolveSlotTime(cohortSettings, settings.slotTimes, lesson.slot) : settings.slotTimes[lesson.slot]
    if (!slotTime || !lesson.summary) continue
    const start = toMinutes(slotTime.start)
    const end = toMinutes(slotTime.end)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue

    if (lesson.partsCount <= 1) {
      pushEvent(lesson, 1, start, end, true)
      continue
    }
    // Բաժանված դասի մասը ցուցադրվում է միայն իր շաբաթներին (1-ին՝ կենտ, 2-րդ՝ զույգ …)
    for (let week = 1; week <= weeks; week += 1) {
      if (partForWeek(week, lesson.partsCount) === lesson.partIndex) pushEvent(lesson, week, start, end, false)
    }
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

export const downloadIcsCalendar = (
  lessons: CalendarLesson[],
  settings: PublicSettings,
  name: string,
  cohortSettings?: CohortSettings,
): void =>
  downloadText(
    buildIcsCalendar(lessons, settings, name, cohortSettings),
    `${toFileName(name)}.ics`,
    'text/calendar;charset=utf-8',
  )
