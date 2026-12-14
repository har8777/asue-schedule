import { DAY_LABELS, SLOT_KEYS, type SlotKey } from '../../schedule/schedule.constants'
import type { SlotTime } from '../../settings/settings.types'
import { entriesForHours, formatEntries, PLAN_SEMESTERS, semesterName } from '../curriculum.constants'
import type { PlanContent, SubjectUsage } from '../curriculum.types'
import { planDaysOf, subjectGroupLabel, subjectsOfSemester, usedEntriesOf } from '../services/plan-export.service'

/** PDF-ը նկարվում է հենց այս տարրից։ */
export const PLAN_EXPORT_ELEMENT_ID = 'plan-export-root'

interface PlanPrintableProps {
  universityName: string
  facultyName: string
  cohortName: string
  content: PlanContent
  usage: SubjectUsage[]
  isPublished: boolean
  defaultSlotTimes: Record<SlotKey, SlotTime>
}

const HEAD_BG = 'bg-[#800000] text-white'

/**
 * Ուսումնական պլանի տպագիր տեսքը։ Էկրանին չի երևում — պահվում է տեսադաշտից
 * դուրս, բայց դասավորված վիճակում, որպեսզի PDF-ի նկարահանումը ճիշտ աշխատի։
 * Խմբագրման կոճակներ այստեղ չկան, ուստի ֆայլը մաքուր փաստաթուղթ է։
 */
export const PlanPrintable = ({
  universityName,
  facultyName,
  cohortName,
  content,
  usage,
  isPublished,
  defaultSlotTimes,
}: PlanPrintableProps) => {
  const days = planDaysOf(content)

  return (
    <div aria-hidden className="pointer-events-none fixed top-0 -left-[10000px] w-[1200px]">
      <div id={PLAN_EXPORT_ELEMENT_ID} className="bg-white p-6 text-black">
        <header className="mb-5 text-center">
          <p className="text-sm font-semibold tracking-wide">{universityName}</p>
          <h1 className="mt-2 text-2xl font-black tracking-[0.3em]">ՈՒՍՈՒՄՆԱԿԱՆ ՊԼԱՆ</h1>
          <p className="mt-2 text-sm font-bold">
            {facultyName} — {cohortName}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {isPublished ? 'Հաստատված պլան' : 'Սևագիր — դեռ հաստատված չէ'}
          </p>
        </header>

        {PLAN_SEMESTERS.map((semester) => {
          const subjects = subjectsOfSemester(content, semester)
          if (subjects.length === 0) return null
          const totalHours = subjects.reduce((sum, subject) => sum + subject.hours, 0)

          return (
            <section key={semester} className="mb-5">
              <h2 className="mb-1.5 text-sm font-bold">{semesterName(semester)}</h2>
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className={HEAD_BG}>
                    <th className="w-10 border border-slate-300 px-2 py-1.5 font-bold">№</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left font-bold">Առարկա</th>
                    <th className="w-24 border border-slate-300 px-2 py-1.5 font-bold">Ժամաքանակ</th>
                    <th className="w-32 border border-slate-300 px-2 py-1.5 font-bold">Շաբաթական մուտք</th>
                    <th className="w-32 border border-slate-300 px-2 py-1.5 font-bold">Նշում</th>
                    <th className="w-28 border border-slate-300 px-2 py-1.5 font-bold">Լրացված</th>
                  </tr>
                </thead>
                <tbody>
                  {subjects.map((subject, index) => (
                    <tr key={`${subject.subject}-${subject.semester}`}>
                      <td className="border border-slate-300 px-2 py-1 text-center">{index + 1}</td>
                      <td className="border border-slate-300 px-2 py-1">{subject.subject}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">{subject.hours}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">
                        {formatEntries(entriesForHours(subject.hours))}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{subjectGroupLabel(subject)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">
                        {formatEntries(usedEntriesOf(usage, subject))}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-bold">
                    <td className="border border-slate-300 px-2 py-1" />
                    <td className="border border-slate-300 px-2 py-1">Ընդամենը</td>
                    <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">{totalHours}</td>
                    <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">
                      {formatEntries(entriesForHours(totalHours))}
                    </td>
                    <td className="border border-slate-300 px-2 py-1" />
                    <td className="border border-slate-300 px-2 py-1" />
                  </tr>
                </tbody>
              </table>
            </section>
          )
        })}

        {content.subjects.length === 0 && (
          <p className="mb-5 text-center text-sm text-slate-500">Պլանում դասընթացներ դեռ չկան։</p>
        )}

        <section className="flex flex-wrap gap-6">
          <div>
            <h2 className="mb-1.5 text-sm font-bold">Ուսումնական օրերը</h2>
            <table className="border-collapse text-[12px]">
              <thead>
                <tr className={HEAD_BG}>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold">Օր</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold">Առաջին դասաժամը</th>
                </tr>
              </thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day}>
                    <td className="border border-slate-300 px-3 py-1">{DAY_LABELS[day]}</td>
                    <td className="border border-slate-300 px-3 py-1 text-center">
                      {content.daySlotStart[day] ?? SLOT_KEYS[0]}
                    </td>
                  </tr>
                ))}
                {days.length === 0 && (
                  <tr>
                    <td className="border border-slate-300 px-3 py-1 text-slate-500" colSpan={2}>
                      Օրեր նշված չեն
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="mb-1.5 text-sm font-bold">Դասաժամերը</h2>
            <table className="border-collapse text-[12px]">
              <thead>
                <tr className={HEAD_BG}>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold">Դասաժամ</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold">Սկիզբ</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold">Ավարտ</th>
                </tr>
              </thead>
              <tbody>
                {SLOT_KEYS.map((slot) => {
                  const time = content.slotTimes[slot] ?? defaultSlotTimes[slot]
                  if (!time) return null
                  return (
                    <tr key={slot}>
                      <td className="border border-slate-300 px-3 py-1 text-center">{slot}</td>
                      <td className="border border-slate-300 px-3 py-1 text-center tabular-nums">{time.start}</td>
                      <td className="border border-slate-300 px-3 py-1 text-center tabular-nums">{time.end}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
