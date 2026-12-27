import type { Migration } from '../core/database/migrations.ts'
import type { Database } from '../core/database/database.ts'
import { createId, nowIso } from '../core/utils/id.ts'
import { withStructureGroups } from '../modules/cohorts/cohort-groups.ts'
import type { CohortStream } from '../modules/cohorts/cohorts.types.ts'
import { withGroups } from '../modules/curriculum/curriculum.service.ts'
import { MAX_EXAMS_PER_COHORT } from '../modules/exams/exams.constants.ts'
import { examSubjectKey, examSubjectName, looseSubjectKey } from '../modules/exams/exams.plan.ts'
import { planGroupCode, type PlanSemester } from '../modules/curriculum/curriculum.constants.ts'
import type { PlanSubject } from '../modules/curriculum/curriculum.types.ts'
import { syncOfficialCatalog } from './catalog-sync.ts'

/**
 * Ֆինանսների պլանների «Քննություն/Ստուգարք» նշումները՝ օգտատիրոջ ֆայլերից
 * («Fin arka 2», «Fin arka 3», «Fin arka 4»)։ «/կN»՝ ամբողջ խմբի նշումը։
 */
const FINANCE_PLAN_MARKS: Record<string, Record<PlanSemester, { exam: string; credit: string }>> = {
  '2-րդ կուրս': {
    1: {
      exam: 'Մաթեմատիկական վիճակագրություն|Բանկային գործ (անհ․աշխ․)|Հավանականությունների տեսություն|Հանրային ֆինանսներ (անհ․աշխ․)|Արժեթղթերի շուկայի մասնակիցներ և ներդրումային ծառայություններ|Միկրոտնտեսագիտություն-1',
      credit: 'Ֆինանսական հաշվառում|/կ10',
    },
    2: {
      exam: 'Կորպորատիվ ֆինանսներ (անհ․աշխ․)|Փիլիսոփայություն|Մակրոտնտեսագիտություն-1|Մաքսային գործ|Կառավարչական հաշվառում|/կ11',
      credit: 'Ապահովագրական գործ|Էկոնոմետրիկայի ներածություն|Ֆիզիկական դաստիարակություն -4',
    },
  },
  '3-րդ կուրս': {
    1: {
      exam: 'Շրջակա միջավայրի տնտեսագիտություն|Մենեջմենթ|Ֆինանսական մաթեմատիկա|Հարկեր (անհ․աշխ․)|Կազմակերպության ֆինանսների կառավարում',
      credit: 'Միջազգային ֆինանսներ|/կ7|/կ1',
    },
    2: {
      exam: 'Ռիսկերի կառավարում|Կայուն և ոչ կայուն եկամտաբերության գործիքներ (անհ․աշխ․)|Ֆինանսական ածանցյալներ|Բանկային մենեջմենթ (անհ․աշխ․)|Ֆինանսական գործառնությունների մոդելավորում-1',
      credit: 'Ֆինանսական վիճակագրություն|/կ2|/կ3',
    },
  },
  '4-րդ կուրս': {
    1: {
      exam: 'Վարքագծային ֆինանսներ|Ներդրումների կառավարում (անհ․աշխ․)|Ֆինանսական գործառնությունների վերլուծություն (անհ․աշխ․)|Տնտեսագիտությունը ֆինանսական շուկաների համար',
      credit: '/կ4|/կ5|/կ6',
    },
    2: {
      exam: 'Ուսումնաարտադրական փորձառություն|Ավարտական աշխատանք',
      credit: '',
    },
  },
}

/** Պլանի առարկայի նշումը ֆայլից. «(1-ին հոսք)» համարակալումը կայքինն է, ֆայլում չկա։ */
const financePlanMark = (cohortName: string, item: PlanSubject): 'exam' | 'credit' | null => {
  const marks = FINANCE_PLAN_MARKS[cohortName]?.[item.semester]
  if (!marks) return null
  const code = planGroupCode(item.subject)
  const key = code ? `/${code}` : looseSubjectKey(item.subject.replace(/\s*\(\d+-(?:ին|րդ) հոսք\)/g, ''))
  const has = (list: string): boolean => list.split('|').some((name) => (code ? name : looseSubjectKey(name)) === key)
  return has(marks.exam) ? 'exam' : has(marks.credit) ? 'credit' : null
}

/**
 * Առկա կուրսերին բաշխում է կառուցվածքով նախատեսված խմբերը (`cohort-groups.ts`)։
 * Արդեն ճիշտ խմբեր ունեցող կուրսը չի փոխվում։ Վերադարձնում է փոխված կուրսերի քանակը։
 */
const applyGroupStructure = (db: Database): number => {
  const rows = db.all<{ id: string; faculty_id: string; name: string; settings: string }>(
    "SELECT id, faculty_id, name, settings FROM cohorts WHERE study_form = 'full_time'",
  )
  let changed = 0
  for (const row of rows) {
    let settings: { streams?: CohortStream[] }
    try {
      settings = JSON.parse(row.settings) as { streams?: CohortStream[] }
    } catch {
      continue
    }
    if (!Array.isArray(settings.streams)) continue
    const streams = withStructureGroups({ facultyId: row.faculty_id, name: row.name, studyForm: 'full_time' }, settings.streams)
    if (JSON.stringify(streams) === JSON.stringify(settings.streams)) continue
    db.run('UPDATE cohorts SET settings = ? WHERE id = ?', JSON.stringify({ ...settings, streams }), row.id)
    changed += 1
  }
  return changed
}

/**
 * Տվյալների միգրացիաներ, որոնք կիրառվում են արդեն գործող բազաներում մեկ անգամ։
 * Նոր բազայում դրանք անվնաս են (ֆակուլտետները դեռ չկան), իսկ տվյալները լրացնում է seed-ը։
 */
export const DATA_MIGRATIONS: Migration[] = [
  {
    version: 3,
    name: 'official-catalog-2026-autumn',
    run: (db) => {
      const { added, removed } = syncOfficialCatalog(db)
      if (added || removed) console.log(`[DB] Տեղեկատուն թարմացվեց. ավելացվեց ${added}, հեռացվեց ${removed}`)
    },
  },
  {
    version: 10,
    name: 'official-signatory-names',
    run: (db) => {
      // Եթե կարգավորումները արդեն պահված են, նոր նախնականները չեն կիրառվում.
      // լրացնում ենք միայն **դատարկ** դաշտերը, օգտատիրոջ գրածին ձեռք չտալով։
      const row = db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'public_settings'")
      if (!row) return
      let stored: Record<string, unknown>
      try {
        stored = JSON.parse(row.value) as Record<string, unknown>
      } catch {
        return
      }
      // Ուսումնական բաժնի պետի պաշտոնում հաճախակի փոփոխություններ են լինում,
      // այդ պատճառով անունը նախապես չենք լրացնում (տես` migration #11)
      const defaults: Record<string, string> = {
        approverName: 'Լ. Դանիելյան',
        partTimeHeadName: 'Ժ. Ստեփանյան',
      }
      let changed = false
      for (const [key, value] of Object.entries(defaults)) {
        if (stored[key] === undefined || stored[key] === '') {
          stored[key] = value
          changed = true
        }
      }
      if (!changed) return
      db.run("UPDATE settings SET value = ? WHERE key = 'public_settings'", JSON.stringify(stored))
      console.log('[DB] Ստորագրողների անունները լրացվեցին պաշտոնական նմուշից')
    },
  },
  {
    version: 11,
    name: 'clear-interim-academic-head-name',
    run: (db) => {
      // #10-ը (եթե արդեն կիրառվել է) ուսումնական բաժնի պետի տեղում լրացրել էր
      // «Ա. Պետրոսյան»-ը. այդ պաշտոնում շատ փոփոխություններ են եղել, ուստի
      // հանում ենք այդ նախնական արժեքը, եթե օգտատերը չի փոխարինել այն այլ անունով։
      const row = db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'public_settings'")
      if (!row) return
      let stored: Record<string, unknown>
      try {
        stored = JSON.parse(row.value) as Record<string, unknown>
      } catch {
        return
      }
      if (stored.academicHeadName !== 'Ա. Պետրոսյան') return
      stored.academicHeadName = ''
      db.run("UPDATE settings SET value = ? WHERE key = 'public_settings'", JSON.stringify(stored))
      console.log('[DB] Ուսումնական բաժնի պետի ժամանակավոր անունը հանվեց կարգավորումներից')
    },
  },
  {
    version: 12,
    name: 'drop-academic-head-signatory',
    run: (db) => {
      // Պաշտոնական թղթային նմուշում դասացուցակի տակ երկու ստորագրող կա՝
      // «Ակադեմիական կազմի սպասարկման բաժնի պետ» և ֆակուլտետի դեկանը։
      // «Ուսումնական բաժնի պետ»-ը մերն էր ավելացրած և հանվում է ամբողջությամբ։
      const row = db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'public_settings'")
      if (!row) return
      let stored: Record<string, unknown>
      try {
        stored = JSON.parse(row.value) as Record<string, unknown>
      } catch {
        return
      }
      const keys = ['academicHeadLabel', 'academicHeadName', 'academicHeadSignature']
      if (!keys.some((key) => key in stored)) return
      for (const key of keys) delete stored[key]
      db.run("UPDATE settings SET value = ? WHERE key = 'public_settings'", JSON.stringify(stored))
      console.log('[DB] «Ուսումնական բաժնի պետ» դաշտերը հանվեցին կարգավորումներից')
    },
  },
  {
    version: 14,
    name: 'plan-subject-semester',
    run: (db) => {
      // Ուսումնական պլանն այսուհետ պահում է երկու կիսամյակն էլ. եղած բոլոր
      // առարկաները վերագրվում են 1-ին կիսամյակին, որպեսզի ոչինչ չփոխվի։
      const rows = db.all<{ cohort_id: string; draft: string; published: string | null }>(
        'SELECT cohort_id, draft, published FROM cohort_plans',
      )
      let changed = 0
      for (const row of rows) {
        const next: Record<'draft' | 'published', string | null> = { draft: row.draft, published: row.published }
        let touched = false
        for (const field of ['draft', 'published'] as const) {
          const raw = next[field]
          if (!raw) continue
          let content: { subjects?: { semester?: number }[] }
          try {
            content = JSON.parse(raw) as { subjects?: { semester?: number }[] }
          } catch {
            continue
          }
          if (!Array.isArray(content.subjects) || content.subjects.every((item) => item?.semester !== undefined)) continue
          content.subjects = content.subjects.map((item) => ({ ...item, semester: item?.semester ?? 1 }))
          next[field] = JSON.stringify(content)
          touched = true
        }
        if (!touched) continue
        db.run('UPDATE cohort_plans SET draft = ?, published = ? WHERE cohort_id = ?', next.draft, next.published, row.cohort_id)
        changed += 1
      }
      if (changed > 0) console.log(`[DB] ${changed} կուրսի պլանի առարկաները վերագրվեցին 1-ին կիսամյակին`)
    },
  },
  {
    version: 15,
    name: 'plan-elective-groups',
    run: (db) => {
      // Ընտրովի և լեզվի խմբերը («/կ5») այսուհետ ժամաքանակ կիսում են. եղած
      // պլաններում ժամերը գրված են միայն մեկ տարբերակի մոտ, մնացածը՝ 0։
      const rows = db.all<{ cohort_id: string; draft: string; published: string | null }>(
        'SELECT cohort_id, draft, published FROM cohort_plans',
      )
      let changed = 0
      for (const row of rows) {
        const next: Record<'draft' | 'published', string | null> = { draft: row.draft, published: row.published }
        let touched = false
        for (const field of ['draft', 'published'] as const) {
          const raw = next[field]
          if (!raw) continue
          let content: { subjects?: PlanSubject[] }
          try {
            content = JSON.parse(raw) as { subjects?: PlanSubject[] }
          } catch {
            continue
          }
          if (!Array.isArray(content.subjects) || content.subjects.length === 0) continue
          const updated = withGroups(content.subjects)
          if (JSON.stringify(updated) === JSON.stringify(content.subjects)) continue
          next[field] = JSON.stringify({ ...content, subjects: updated })
          touched = true
        }
        if (!touched) continue
        db.run('UPDATE cohort_plans SET draft = ?, published = ? WHERE cohort_id = ?', next.draft, next.published, row.cohort_id)
        changed += 1
      }
      if (changed > 0) console.log(`[DB] ${changed} կուրսի պլանում ընտրովի խմբերը հավասարեցվեցին`)
    },
  },
  {
    version: 17,
    name: 'official-rooms-2026',
    run: (db) => {
      // ՀՊՏՀ-ի լսարանների իրական ցանկը՝ ըստ ֆակուլտետների (օգտատիրոջ ֆայլը,
      // 2026-12-05)։ Ավտոմատ ստեղծված 101…315 ցանկը **ամբողջովին փոխարինվում է**։
      // 5-րդ մասնաշենքի լսարանները դիտմամբ ներառված չեն։
      const ROOMS: Record<string, string[]> = {
        management: ['205', '207', '214', '215', '217', '221', '303', '308', '311', '312', '315', '327', '329'],
        accounting: ['11', '21', '22', '31', '32'],
        finance: ['101', '105', '201', '202', '205', '206', '210', '211', '212', '308', '310', '311', '312', '317'],
        economics: ['14', '22', '32', '42', '52', '54', '60', '62', '72', '74', '80', '82', '92'],
        marketing: ['1', '3', '4', '105', '201', '205', '207', '208', '214', '303', '307', '308', '310', '311', '317'],
        it: ['101', '102', '108', '204', '205', '208', '210/1', '210/2', '301', '302', '304', '305', '309', '311'],
      }

      const now = new Date().toISOString()
      let replaced = 0
      for (const [facultyId, rooms] of Object.entries(ROOMS)) {
        const faculty = db.get<{ id: string }>('SELECT id FROM faculties WHERE id = ?', facultyId)
        if (!faculty) continue
        db.run("DELETE FROM catalog_items WHERE faculty_id = ? AND type = 'room'", facultyId)
        for (const name of rooms) {
          db.run(
            "INSERT INTO catalog_items (id, faculty_id, type, name, floor, created_at) VALUES (?, ?, 'room', ?, '', ?)",
            crypto.randomUUID(),
            facultyId,
            name,
            now,
          )
        }
        replaced += rooms.length
      }
      if (replaced > 0) console.log(`[DB] Լսարանների ցանկը թարմացվեց՝ ${replaced} լսարան ըստ ֆակուլտետների`)
    },
  },
  {
    version: 22,
    name: 'group-structure-2026',
    run: (db) => {
      /**
       * Առկա բակալավրիատի կուրսերի խմբերը բաշխվում են հոսքերին կանոնով՝
       * N-րդ հոսք → (2N−1) և 2N խմբեր (քանակները՝ `cohort-groups.ts`-ում)։
       * Հոսքերի քանակը **չի փոխվում** (հոսք ջնջելը կջնջեր նրա դասերը). խումբ
       * չստացած հոսքը պարզապես չի մասնակցում քննագրաֆիկի ինքնալրացմանը։
       */
      const changed = applyGroupStructure(db)
      if (changed > 0) console.log(`[DB] ${changed} կուրսում խմբերը բաշխվեցին հոսքերին (հոսք N → խումբ 2N−1, 2N)`)
    },
  },
  {
    version: 23,
    name: 'exam-plan-subject-names',
    run: (db) => {
      /**
       * Պլանից ինքնաշխատ ավելացված տողերի անունների ուղղում։ Առաջին տարբերակը
       * առարկան գրում էր պլանի ֆայլի ձևով («Մասնագիտական օտար լեզու - 1
       * (Անգլերեն) /կ7»), և օտար լեզվի ամեն տարբերակ առանձին տողեր էր ստանում,
       * թեև քննագրաֆիկում դա մեկ առարկա է։
       *
       * Դիպչվում են **միայն չլրացված** տողերը (առանց դասախոսի, օրվա և ժամի),
       * այսինքն՝ հենց ինքնաշխատ ավելացվածները։ Եթե նույն առարկան կուրսում արդեն
       * կա, ավելորդ տողը հանվում է, այլապես անունը բերվում է քննագրաֆիկի ձևի։
       */
      const all = db.all<{
        id: string
        cohort_id: string
        stream_id: string | null
        group_id: string | null
        subject: string
        is_blank: number
      }>(
        `SELECT id, cohort_id, stream_id, group_id, subject,
                (lecturer = '' AND COALESCE(assistant, '') = '' AND exam_date = '' AND start_time = '') AS is_blank
         FROM cohort_exams ORDER BY cohort_id, subject, id`,
      )
      const isCandidate = (row: (typeof all)[number]): boolean =>
        row.is_blank === 1 && examSubjectName(row.subject) !== row.subject.trim()
      const taken = new Set(all.filter((row) => !isCandidate(row)).map((row) => `${row.cohort_id}::${looseSubjectKey(row.subject)}`))
      const renamedUnits = new Set<string>()
      let removed = 0
      let renamed = 0
      for (const row of all) {
        if (!isCandidate(row)) continue
        const key = `${row.cohort_id}::${examSubjectKey(row.subject)}`
        const unit = `${key}::${row.stream_id ?? ''}::${row.group_id ?? ''}`
        if (taken.has(key) || renamedUnits.has(unit)) {
          db.run('DELETE FROM cohort_exams WHERE id = ?', row.id)
          removed += 1
        } else {
          db.run('UPDATE cohort_exams SET subject = ? WHERE id = ?', examSubjectName(row.subject), row.id)
          renamedUnits.add(unit)
          renamed += 1
        }
      }
      if (removed || renamed) {
        console.log(`[DB] Քննագրաֆիկ. պլանից եկած տողերի անուններն ուղղվեցին (${renamed}), կրկնվողները հանվեցին (${removed})`)
      }
    },
  },
  {
    version: 25,
    name: 'group-structure-repair',
    run: (db) => {
      /**
       * Ջնջված և նորից ստեղծված կուրսը (կամ կարգավորումները պահպանած կուրսը)
       * կորցնում էր իր խմբերը, և պլանից եկած քննագրաֆիկի տողերը գրվում էին ըստ
       * հոսքերի՝ դատարկ «Խումբը» սյունակով։ Այստեղ՝
       *
       * 1. խմբերը վերականգնվում են կառուցվածքով (ինչպես #22-ում),
       * 2. **չլրացված** (առանց դասախոսի, օրվա և ժամի) հոսքի տողը փոխարինվում է
       *    այդ հոսքի ամեն խմբի համար մեկ տողով։ Լրացված տողերին ձեռք չի տրվում։
       */
      const changed = applyGroupStructure(db)

      const cohorts = db.all<{ id: string; settings: string }>('SELECT id, settings FROM cohorts')
      let expanded = 0
      for (const cohort of cohorts) {
        let streams: CohortStream[]
        try {
          streams = (JSON.parse(cohort.settings) as { streams?: CohortStream[] }).streams ?? []
        } catch {
          continue
        }
        const groupsOf = new Map(streams.map((stream) => [stream.id, stream.groups ?? []]))
        const rows = db.all<{
          id: string
          stream_id: string | null
          group_id: string | null
          subject: string
          is_blank: number
        }>(
          `SELECT id, stream_id, group_id, subject,
                  (lecturer = '' AND COALESCE(assistant, '') = '' AND exam_date = '' AND start_time = ''
                   AND COALESCE(retake1_date, '') = '' AND COALESCE(retake2_date, '') = '') AS is_blank
           FROM cohort_exams WHERE cohort_id = ? ORDER BY subject, id`,
          cohort.id,
        )
        const taken = new Set(
          rows.filter((row) => row.group_id).map((row) => `${row.stream_id}::${row.group_id}::${looseSubjectKey(row.subject)}`),
        )
        let count = rows.length
        for (const row of rows) {
          const groups = row.stream_id ? (groupsOf.get(row.stream_id) ?? []) : []
          if (row.group_id || row.is_blank !== 1 || groups.length === 0) continue
          const missing = groups.filter((group) => !taken.has(`${row.stream_id}::${group.id}::${looseSubjectKey(row.subject)}`))
          // Սահմանաչափից դուրս չենք գալիս. այդ դեպքում տողը մնում է ինչպես կա
          if (count - 1 + missing.length > MAX_EXAMS_PER_COHORT) continue
          for (const group of missing) {
            db.run(
              `INSERT INTO cohort_exams (id, cohort_id, stream_id, group_id, subject, lecturer, assistant, assistant2, room,
                                         exam_date, start_time, end_time, kind, exam_form, retake1_date, retake1_time,
                                         retake2_date, retake2_time, note, updated_at, updated_by)
               SELECT ?, cohort_id, stream_id, ?, subject, lecturer, assistant, assistant2, room,
                      exam_date, start_time, end_time, kind, exam_form, retake1_date, retake1_time,
                      retake2_date, retake2_time, note, updated_at, updated_by
               FROM cohort_exams WHERE id = ?`,
              createId(),
              group.id,
              row.id,
            )
            taken.add(`${row.stream_id}::${group.id}::${looseSubjectKey(row.subject)}`)
          }
          db.run('DELETE FROM cohort_exams WHERE id = ?', row.id)
          count += missing.length - 1
          expanded += 1
        }
      }
      if (changed > 0 || expanded > 0) {
        console.log(`[DB] Խմբերը վերականգնվեցին ${changed} կուրսում, քննագրաֆիկի ${expanded} տող բաժանվեց ըստ խմբերի`)
      }
    },
  },
  {
    version: 29,
    name: 'rooms-from-inventory-2026-12-27',
    run: (db) => {
      // Լսարանների ցանկի լրացում ՀՊՏՀ-ի գույքագրումից (օգտատիրոջ ֆայլը, 2026-12-27)։
      // **Միայն ավելացնում է.** ֆայլում են միայն էկրան ունեցող լսարանները, ուստի
      // կայքում արդեն եղածը (օր.՝ մարքեթինգի 1, 3, 4) չի ջնջվում։ Ֆայլի
      // «Լսարան (303) Չինական»-ը մարքեթինգի արդեն եղած 303-ն է։ 5-րդ մասնաշենքի
      // լսարանները ներառված չեն՝ այն ֆակուլտետի չի պատկանում (ինչպես #17-ում)։
      const ROOMS: Record<string, string> = {
        management:
          '104|105|107|108|110|111|112|204|205|207|214|215|217|221|302|303|304|305|307|308|311|312|315|327|328|329|Նիստերի դահլիճ|Կենտրոնական դահլիճ',
        accounting: '11|21|22|31|32',
        finance:
          '101|102|104|105|106|201|202|205|206|207|208|210|211|212|301|302|303|305|306|307|308|309|310|311|312|314|317|Tempus|Tempus (Փոքր սրահ)',
        economics: '14|22|23|24|32|33|34|42|43|44|52|53|54|60|62|63|64|72|73|74|80|82|85|90|92|93|94',
        marketing:
          '101|102|103|104|105|201|203|205|207|208|211|213|214|219|220|301|303|306|307|308|310|311|312|317',
        it: '101|102|107|108|204|205|208|211|212|301|302|303|304|305|308|309|311',
      }

      let added = 0
      for (const [facultyId, rooms] of Object.entries(ROOMS)) {
        if (!db.get('SELECT id FROM faculties WHERE id = ?', facultyId)) continue
        for (const name of rooms.split('|')) {
          added += db.run(
            `INSERT INTO catalog_items (id, faculty_id, type, name, floor, created_at) VALUES (?, ?, 'room', ?, '', ?)
             ON CONFLICT (faculty_id, type, name) DO NOTHING`,
            createId(),
            facultyId,
            name,
            nowIso(),
          )
        }
      }
      if (added > 0) console.log(`[DB] Լսարանների ցանկը լրացվեց՝ ավելացավ ${added} լսարան`)
    },
  },
  {
    // 30 համարը սխեմայի միգրացիա է (core/database/migrations.ts)
    version: 31,
    name: 'finance-plan-assessments-2026-12-27',
    run: (db) => {
      // Այս պլանները ներմուծվել էին, քանի դեռ կայքը «Քննություն/Ստուգարք» սյունակները
      // չէր կարդում, ուստի քննագրաֆիկը դրանցից չէր կազմվում։ Լրացվում են միայն
      // դատարկ նշումները, առարկաներին և ժամերին ձեռք չի տրվում։
      const plans = db.all<{ cohort_id: string; name: string; draft: string; published: string | null }>(
        `SELECT p.cohort_id, c.name, p.draft, p.published FROM cohort_plans p JOIN cohorts c ON c.id = p.cohort_id
         WHERE c.faculty_id = 'finance' AND c.study_form = 'full_time'`,
      )
      let filled = 0
      const fill = (cohortName: string, raw: string | null): string | null => {
        if (!raw) return raw
        try {
          const content = JSON.parse(raw) as { subjects?: PlanSubject[] }
          if (!Array.isArray(content.subjects)) return raw
          const subjects = content.subjects.map((item) => {
            const mark = item.assessment ? null : financePlanMark(cohortName, item)
            if (!mark) return item
            filled += 1
            return { ...item, assessment: mark }
          })
          return JSON.stringify({ ...content, subjects })
        } catch {
          return raw
        }
      }
      for (const plan of plans) {
        if (!FINANCE_PLAN_MARKS[plan.name]) continue
        db.run(
          'UPDATE cohort_plans SET draft = ?, published = ? WHERE cohort_id = ?',
          fill(plan.name, plan.draft),
          fill(plan.name, plan.published),
          plan.cohort_id,
        )
      }
      if (filled > 0) console.log(`[DB] Ֆինանսների պլաններում լրացվեց ${filled} «Քննություն/Ստուգարք» նշում`)
    },
  },
]
