/**
 * Ներմուծում է հեռակա ուսուցման (նստաշրջանային) դասացուցակները բազա՝
 * distance-schedules.json ֆայլից (ստացված պաշտոնական Excel ֆայլերից)։
 *
 * Գործարկում (server թղթապանակից).
 *   npm run import:distance
 *
 * Սկրիպտը idempotent է. կրկին գործարկելիս նույն կուրսերը թարմացվում են,
 * դրանց հին դասերը ջնջվում են և փոխարինվում JSON-ի տվյալներով։
 * Մյուս (առկա) կուրսերին ձեռք չի տալիս։
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Database } from '../src/core/database/database.ts'

interface ImportPart {
  subject: string
  lecturers: string[]
  rooms: string[]
}

interface ImportLesson {
  date: string
  slot: string
  streamId: string
  parts: ImportPart[]
}

interface ImportCohort {
  name: string
  streams: { id: string; name: string }[]
  sessionDates: string[]
  lessons: ImportLesson[]
}

interface ImportFaculty {
  facultyId: string
  cohorts: ImportCohort[]
}

interface ImportFile {
  faculties: ImportFaculty[]
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const databasePath = process.env.DATABASE_PATH ?? path.join(scriptDir, '..', 'data', 'schedule.db')
const dataPath = path.join(scriptDir, 'distance-schedules.json')

/** Հեռակա կուրսերը ցուցակներում հայտնվում են առկա կուրսերից հետո։ */
const SESSION_SORT_BASE = 100

const data = JSON.parse(readFileSync(dataPath, 'utf8')) as ImportFile
const db = new Database(databasePath)

interface FacultyRow {
  id: string
  name: string
}

interface CohortRow {
  id: string
  sort_order: number
}

const nowIso = () => new Date().toISOString()

let createdCohorts = 0
let updatedCohorts = 0
let insertedLessons = 0
let removedLessons = 0

db.transaction(() => {
  for (const faculty of data.faculties) {
    const row = db.get<FacultyRow>('SELECT id, name FROM faculties WHERE id = ?', faculty.facultyId)
    if (!row) {
      console.warn(`[SKIP] Ֆակուլտետը չի գտնվել բազայում. id='${faculty.facultyId}'`)
      continue
    }

    faculty.cohorts.forEach((cohort, index) => {
      const settings = JSON.stringify({
        streams: cohort.streams,
        days: [],
        daySlotStart: {},
        mode: 'session',
        sessionDates: cohort.sessionDates,
        sessionSlotStart: '5-6',
      })

      const existing = db.get<CohortRow>(
        'SELECT id, sort_order FROM cohorts WHERE faculty_id = ? AND name = ?',
        row.id,
        cohort.name,
      )

      let cohortId: string
      if (existing) {
        cohortId = existing.id
        db.run('UPDATE cohorts SET kind = ?, settings = ? WHERE id = ?', 'program', settings, cohortId)
        removedLessons += db.run('DELETE FROM lessons WHERE cohort_id = ?', cohortId)
        updatedCohorts++
      } else {
        cohortId = randomUUID()
        db.run(
          'INSERT INTO cohorts (id, faculty_id, name, kind, sort_order, exam_sort_order, settings) VALUES (?, ?, ?, ?, ?, ?, ?)',
          cohortId,
          row.id,
          cohort.name,
          'program',
          SESSION_SORT_BASE + index,
          SESSION_SORT_BASE + index,
          settings,
        )
        createdCohorts++
      }

      for (const lesson of cohort.lessons) {
        db.run(
          `INSERT INTO lessons (id, cohort_id, day, slot, stream_id, parts, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT (cohort_id, day, slot, stream_id)
           DO UPDATE SET parts = excluded.parts, updated_at = excluded.updated_at`,
          randomUUID(),
          cohortId,
          lesson.date,
          lesson.slot,
          lesson.streamId,
          JSON.stringify(lesson.parts),
          nowIso(),
        )
        insertedLessons++
      }
      console.log(`[OK] ${row.name} → «${cohort.name}»՝ ${cohort.lessons.length} դաս, ${cohort.sessionDates.length} օր`)
    })
  }
})

db.close()
console.log(
  `\nԱվարտված է։ Ստեղծվեց ${createdCohorts} կուրս, թարմացվեց ${updatedCohorts} կուրս, ` +
    `գրվեց ${insertedLessons} դաս (հինը ջնջվեց՝ ${removedLessons})։`,
)
