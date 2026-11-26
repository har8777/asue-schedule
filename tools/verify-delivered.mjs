// Առաքված տարբերակի կենդանի ստուգում առանձին բազայի վրա (probe-verify.db)։
const base = 'http://127.0.0.1:4310/api/v1'
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}

// 1) Մուտք
const loginResponse = await fetch(`${base}/auth/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'superadmin', password: 'Probe-Verify-2026' }),
})
const login = await loginResponse.json()
check('մուտք superadmin-ով', loginResponse.status === 200 && Boolean(login.token), `status ${loginResponse.status}`)
const H = { 'content-type': 'application/json', authorization: `Bearer ${login.token}` }

const faculties = await (await fetch(`${base}/faculties`)).json()
const cohort = faculties[0].cohorts[0]
check('հանրային ֆակուլտետների ցանկ', faculties.length === 7, `${faculties.length} ֆակուլտետ`)

// 2) Քննագրաֆիկ՝ ստեղծում
const create = await fetch(`${base}/cohorts/${cohort.id}/exams`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ subject: 'Ստուգողական առարկա', lecturer: 'Ս. Ստուգող', room: '101', date: '2027-02-10', startTime: '09:00', endTime: '11:00', kind: 'exam' }),
})
const exam = await create.json()
check('քննություն ավելացնել', create.status === 201 && exam.id, `status ${create.status}`)

// 3) Բախում՝ նույն դասախոս, համընկնող ժամ
const conflict = await fetch(`${base}/cohorts/${cohort.id}/exams`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ subject: 'Այլ առարկա', lecturer: 'Ս. Ստուգող', room: '202', date: '2027-02-10', startTime: '10:00', endTime: '12:00', kind: 'credit' }),
})
const conflictBody = await conflict.json()
check('բախումը մերժվում է (409)', conflict.status === 409, conflictBody.message?.slice(0, 60))

// 4) Խմբագրում և ջնջում
const patch = await fetch(`${base}/cohorts/${cohort.id}/exams/${exam.id}`, {
  method: 'PATCH', headers: H, body: JSON.stringify({ subject: 'Փոփոխված առարկա', lecturer: 'Ս. Ստուգող', room: '101', date: '2027-02-10', startTime: '09:00', endTime: '11:00', kind: 'consult' }),
})
check('քննության խմբագրում', patch.status === 200)
const remove = await fetch(`${base}/cohorts/${cohort.id}/exams/${exam.id}`, { method: 'DELETE', headers: H })
check('քննության ջնջում', remove.status === 204)
const list = await (await fetch(`${base}/cohorts/${cohort.id}/exams`)).json()
check('քննագրաֆիկի հանրային ընթերցում', Array.isArray(list.exams), `${list.exams.length} գրառում`)

// 5) Պահուստ v2 և շրջանառություն
const backup = await (await fetch(`${base}/backup`, { headers: H })).json()
const keys = ['divisions', 'plans', 'exams'].every((key) => Array.isArray(backup[key]))
check('պահուստը v2 է և ներառում է նոր բաժինները', backup.version === 2 && keys, `version ${backup.version}`)
const restore = await fetch(`${base}/backup/restore`, { method: 'POST', headers: H, body: JSON.stringify(backup) })
const restored = await restore.json()
check('վերականգնումը հաջող է', restore.status === 200 && restored.lessons === backup.lessons.length, `դասեր ${restored.lessons}`)
const after = await (await fetch(`${base}/backup`, { headers: H })).json()
check('վերականգնումից հետո տվյալները նույնն են', after.faculties.length === backup.faculties.length && after.lessons.length === backup.lessons.length)

// 6) Անվտանգություն՝ այլ ֆակուլտետի բաժին
const division = await (await fetch(`${base}/faculties/${faculties[1].id}/divisions`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'Ստուգող բաժին' }) })).json()
const crossCohort = await fetch(`${base}/faculties/${faculties[0].id}/cohorts`, {
  method: 'POST', headers: H, body: JSON.stringify({ name: 'Խաչվող կուրս', kind: 'year', divisionId: division.id }),
})
check('այլ ֆակուլտետի բաժինը մերժվում է', crossCohort.status === 400, `status ${crossCohort.status}`)

// 7) Սևագիր ֆակուլտետի կուրսի հրապարակում
const draftFaculty = await (await fetch(`${base}/faculties`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'Սևագիր ֆակուլտետ', shortName: 'Սևագիր', building: 'Սևագիր' }) })).json()
const draftCohort = draftFaculty.cohorts?.[0] ?? (await (await fetch(`${base}/faculties/${draftFaculty.id}/cohorts`, { method: 'POST', headers: H, body: JSON.stringify({ name: '1-ին կուրս', kind: 'year' }) })).json())
const publish = await fetch(`${base}/cohorts/${draftCohort.id}/publish`, { method: 'POST', headers: H })
check('սևագիր ֆակուլտետի կուրսը չի հրապարակվում', publish.status === 400, `status ${publish.status}`)

// 8) Ստատիկ ֆայլեր՝ HEAD և Content-Length
const indexResponse = await fetch('http://127.0.0.1:4310/')
const html = await indexResponse.text()
const asset = /src="(\/assets\/[^"]+)"/.exec(html)?.[1]
const head = await fetch(`http://127.0.0.1:4310${asset}`, { method: 'HEAD' })
check('ստատիկ ֆայլի HEAD և Content-Length', head.status === 200 && Boolean(head.headers.get('content-length')), `${head.status} ${head.headers.get('content-length')} bytes`)
const missing = await fetch('http://127.0.0.1:4310/assets/does-not-exist.js')
check('բացակայող ֆայլը 404 է (սերվերը չի ընկնում)', missing.status === 404, `status ${missing.status}`)

const failed = results.filter((item) => !item.ok)
console.log(`\n${results.length - failed.length}/${results.length} ստուգում անցավ`)
process.exit(failed.length ? 1 : 0)
