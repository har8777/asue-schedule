import type { Migration } from '../core/database/migrations.ts'
import { withGroups } from '../modules/curriculum/curriculum.service.ts'
import type { PlanSubject } from '../modules/curriculum/curriculum.types.ts'
import { syncOfficialCatalog } from './catalog-sync.ts'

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
]
