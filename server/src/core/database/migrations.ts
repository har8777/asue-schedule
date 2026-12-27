import type { Database } from './database.ts'

/** Սխեմայի (sql) կամ տվյալների (run) միգրացիա։ Յուրաքանչյուրը կիրառվում է միայն մեկ անգամ։ */
export interface Migration {
  version: number
  name: string
  sql?: string
  run?: (db: Database) => void
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial-schema',
    sql: `
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE faculties (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        short_name TEXT NOT NULL DEFAULT '',
        building TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE cohorts (
        id TEXT PRIMARY KEY,
        faculty_id TEXT NOT NULL REFERENCES faculties(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'year' CHECK (kind IN ('year', 'program')),
        sort_order INTEGER NOT NULL DEFAULT 0,
        settings TEXT NOT NULL,
        UNIQUE (faculty_id, name)
      );

      CREATE TABLE lessons (
        id TEXT PRIMARY KEY,
        cohort_id TEXT NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        slot TEXT NOT NULL,
        stream_id TEXT NOT NULL,
        parts TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT,
        UNIQUE (cohort_id, day, slot, stream_id)
      );
      CREATE INDEX idx_lessons_day_slot ON lessons (day, slot);

      CREATE TABLE catalog_items (
        id TEXT PRIMARY KEY,
        faculty_id TEXT NOT NULL REFERENCES faculties(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('subject', 'lecturer', 'room')),
        name TEXT NOT NULL,
        floor TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE (faculty_id, type, name)
      );

      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ADMIN')),
        faculty_id TEXT REFERENCES faculties(id) ON DELETE SET NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE change_log (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        user_id TEXT,
        user_name TEXT NOT NULL,
        faculty_id TEXT,
        cohort_id TEXT,
        cohort_name TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        day TEXT NOT NULL DEFAULT '',
        slot TEXT NOT NULL DEFAULT '',
        stream_id TEXT NOT NULL DEFAULT '',
        before_value TEXT,
        after_value TEXT
      );
      CREATE INDEX idx_change_log_created ON change_log (created_at DESC);
    `,
  },
  {
    version: 2,
    name: 'separate-faculty-buildings',
    // Ֆակուլտետները առանձին մասնաշենքերում են. դատարկ մասնաշենքը փոխարինվում է ֆակուլտետի անունով
    sql: `UPDATE faculties SET building = name WHERE building = '';`,
  },
  {
    version: 4,
    name: 'cohort-curriculum-plans',
    // Ուսումնական պլան. սևագիրը տեսնում է միայն super admin-ը, հաստատվածը՝ բոլորը
    sql: `
      CREATE TABLE cohort_plans (
        cohort_id TEXT PRIMARY KEY REFERENCES cohorts(id) ON DELETE CASCADE,
        draft TEXT NOT NULL,
        published TEXT,
        updated_at TEXT NOT NULL,
        published_at TEXT,
        published_by TEXT
      );
    `,
  },
  {
    version: 5,
    name: 'faculty-cohort-publishing',
    // Նոր ֆակուլտետն ու կուրսը մնում են սևագիր՝ մինչև գլխավոր ադմինի հրապարակումը։
    // Առկա տվյալները մնում են հրապարակված, որպեսզի ոչինչ չանհետանա։
    sql: `
      ALTER TABLE faculties ADD COLUMN is_published INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE cohorts ADD COLUMN is_published INTEGER NOT NULL DEFAULT 1;
    `,
  },
  {
    version: 6,
    name: 'faculty-divisions-and-dean',
    // Ֆակուլտետին կցված բաժին (օր.՝ «Հեռակա»)՝ մայր ֆակուլտետի ներսում, առանձին խմբով։
    // Դատարկ building նշանակում է, որ բաժինը օգտագործում է մայր ֆակուլտետի լսարանները։
    sql: `
      CREATE TABLE faculty_divisions (
        id TEXT PRIMARY KEY,
        faculty_id TEXT NOT NULL REFERENCES faculties(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        building TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_published INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (faculty_id, name)
      );
      CREATE INDEX idx_divisions_faculty ON faculty_divisions (faculty_id);

      ALTER TABLE cohorts ADD COLUMN division_id TEXT REFERENCES faculty_divisions(id) ON DELETE SET NULL;
      ALTER TABLE faculties ADD COLUMN dean TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    version: 7,
    name: 'cohort-study-form',
    // Առկա և հեռակա ուսուցման դասացուցակներն ունեն տարբեր ձևաչափ
    sql: `ALTER TABLE cohorts ADD COLUMN study_form TEXT NOT NULL DEFAULT 'full_time';`,
  },
  {
    version: 8,
    name: 'detect-existing-part-time-cohorts',
    // Արդեն ստեղծված «Հեռակա …» կուրսերը ստանում են հեռակա ուսուցման ձևաչափը
    sql: `
      UPDATE cohorts SET study_form = 'part_time'
      WHERE study_form = 'full_time'
        AND (name LIKE '%Հեռակա%'
             OR division_id IN (SELECT id FROM faculty_divisions WHERE name LIKE '%Հեռակա%'));
    `,
  },
  {
    version: 9,
    name: 'faculty-dean-signature',
    sql: `
      ALTER TABLE faculties ADD COLUMN dean_signature TEXT NOT NULL DEFAULT '';
      -- Պաշտոնական նմուշից հայտնի միակ դեկանը. արդեն լրացվածին ձեռք չի տալիս
      UPDATE faculties SET dean = 'Մ. Մովսիսյան' WHERE id = 'management' AND dean = '';
    `,
  },
  {
    version: 13,
    name: 'cohort-exams',
    // Քննագրաֆիկ. յուրաքանչյուր գրառում պատկանում է կուրսին և (ըստ ցանկության) հոսքին։
    // stream_id-ն դատարկ է, երբ քննությունը ընդհանուր է կուրսի բոլոր հոսքերի համար։
    sql: `
      CREATE TABLE cohort_exams (
        id TEXT PRIMARY KEY,
        cohort_id TEXT NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
        stream_id TEXT,
        subject TEXT NOT NULL,
        lecturer TEXT NOT NULL,
        room TEXT NOT NULL,
        exam_date TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('exam', 'credit', 'consult', 'defense')),
        note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        updated_by TEXT
      );
      CREATE INDEX idx_cohort_exams_cohort ON cohort_exams (cohort_id, exam_date, start_time);
      CREATE INDEX idx_cohort_exams_date ON cohort_exams (exam_date, start_time);
    `,
  },
  {
    version: 16,
    name: 'catalog-type-index',
    // Դասախոսների ցանկը ընդհանուր է բոլոր ֆակուլտետների համար, ուստի կարդացվում է
    // ըստ տեսակի. առանց ինդեքսի դա ամբողջ աղյուսակի զննում էր։
    sql: `CREATE INDEX IF NOT EXISTS idx_catalog_type_name ON catalog_items (type, name);`,
  },
  {
    version: 18,
    name: 'room-grants',
    // Տրամադրված լսարաններ։ Հաշվապահական հաշվառման և աուդիտի ֆակուլտետը սեփական
    // լսարաններ քիչ ունի և օգտվում է մյուսներից։ Գլխավոր ադմինը թույլատրում է
    // կոնկրետ լսարանը կոնկրետ ֆակուլտետին, և այն երևում է նրա ցուցակում՝
    // տիրոջ ֆակուլտետի առաջին տառով (օր.՝ «Կ205»)։
    sql: `
      CREATE TABLE room_grants (
        id TEXT PRIMARY KEY,
        room_item_id TEXT NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
        to_faculty_id TEXT NOT NULL REFERENCES faculties(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        UNIQUE (room_item_id, to_faculty_id)
      );
      CREATE INDEX idx_room_grants_faculty ON room_grants (to_faculty_id);
    `,
  },
  {
    version: 19,
    name: 'user-position',
    // Օգտատիրոջ **անունը** և **պաշտոնը** առանձին դաշտեր են։ Մինչ այս երկուսն էլ
    // գրվում էին `display_name`-ում («Անուն / պաշտոն»), ինչը խառնում էր դրանք։
    // Հին տողերը մնում են ինչպես կան՝ պաշտոնը դատարկ է, մինչև լրացվի։
    sql: `ALTER TABLE users ADD COLUMN position TEXT NOT NULL DEFAULT ''`,
  },
  {
    version: 20,
    name: 'user-permissions',
    // Առանձին թույլտվություններ՝ JSON զանգված։ Դատարկը նշանակում է «ոչինչ չի
    // թույլատրված», ուստի հին հաշիվների իրավունքները չեն փոխվում։
    // SQLite-ում CHECK-ը ALTER-ով չի փոխվում, ուստի աղյուսակը վերակառուցվում է՝
    // տվյալները պատճենելով։ Ավելանում է նաև `permissions` սյունակը (JSON զանգված,
    // նախնականը՝ դատարկ, այսինքն՝ ոչինչ թույլատրված չէ)։
    sql: `
      CREATE TABLE users_new (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        position TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ACADEMIC_STAFF', 'ADMIN')),
        permissions TEXT NOT NULL DEFAULT '[]',
        faculty_id TEXT REFERENCES faculties(id) ON DELETE SET NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      INSERT INTO users_new (id, username, display_name, position, password_hash, role, permissions, faculty_id, is_active, created_at, updated_at)
        SELECT
          id,
          username,
          display_name,
          position,
          password_hash,
          -- Հին բազաներում կարող են մնացած լինել այլևս գոյություն չունեցող դերեր
          -- (օր.՝ 'EDITOR')։ Այդպիսի հաշիվը չի կորչում. դառնում է ակադեմիական
          -- կազմի բաժին՝ **զրո թույլտվությամբ**, այսինքն՝ տեսնում է, բայց ոչինչ
          -- չի կարող փոխել, քանի դեռ գլխավոր ադմինը չի բացել։
          CASE WHEN role IN ('SUPER_ADMIN', 'ACADEMIC_STAFF', 'ADMIN') THEN role ELSE 'ACADEMIC_STAFF' END,
          '[]',
          -- Ֆակուլտետին կապված է միայն ֆակուլտետի ադմինը
          CASE WHEN role = 'ADMIN' THEN faculty_id ELSE NULL END,
          is_active,
          created_at,
          updated_at
        FROM users;

      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `,
  },
  {
    version: 21,
    name: 'exam-official-fields',
    // Պաշտոնական քննագրաֆիկի սյունակները՝ խումբ, երկու սեմինարավար,
    // երկու լուծարքի օր/ժամ և քննության ձև։ Հին տողերում դատարկ են։
    sql: `
      ALTER TABLE cohort_exams ADD COLUMN group_id TEXT;
      ALTER TABLE cohort_exams ADD COLUMN assistant TEXT NOT NULL DEFAULT '';
      ALTER TABLE cohort_exams ADD COLUMN assistant2 TEXT NOT NULL DEFAULT '';
      ALTER TABLE cohort_exams ADD COLUMN retake1_date TEXT NOT NULL DEFAULT '';
      ALTER TABLE cohort_exams ADD COLUMN retake1_time TEXT NOT NULL DEFAULT '';
      ALTER TABLE cohort_exams ADD COLUMN retake2_date TEXT NOT NULL DEFAULT '';
      ALTER TABLE cohort_exams ADD COLUMN retake2_time TEXT NOT NULL DEFAULT '';
      ALTER TABLE cohort_exams ADD COLUMN exam_form TEXT NOT NULL DEFAULT 'oral';
      CREATE INDEX idx_cohort_exams_group ON cohort_exams (cohort_id, stream_id, group_id);
    `,
  },
  {
    // 22 և 23 համարները տվյալների միգրացիաներ են (seed/data-migrations.ts)
    version: 24,
    name: 'cohort-exam-order',
    // Քննագրաֆիկի էջերի հերթականությունը առանձին է դասացուցակի հերթականությունից։
    // Սկզբում նույնն է, ինչ դասացուցակինը, որ ադմինի դասավորածը չկորչի։
    sql: `
      ALTER TABLE cohorts ADD COLUMN exam_sort_order INTEGER NOT NULL DEFAULT 0;
      UPDATE cohorts SET exam_sort_order = sort_order;
    `,
  },
  {
    // 25 համարը տվյալների միգրացիա է (seed/data-migrations.ts)
    version: 26,
    name: 'exam-approval-workflow',
    // Քննագրաֆիկի հաստատման շղթան՝ փոխդեկան → ակադեմիական կազմի սպասարկման
    // բաժնի պետ → պրոռեկտոր → գլխավոր ադմինի հրապարակում։
    //
    // 1. Նոր դեր՝ PRORECTOR։ SQLite-ում CHECK-ը ALTER-ով չի փոխվում, ուստի
    //    users աղյուսակը վերակառուցվում է՝ տվյալները նույնությամբ պատճենելով
    //    (ինչպես #20-ում)։ Այդ աղյուսակին ուրիշ աղյուսակ FK-ով չի հղվում։
    // 2. Ֆակուլտետի կարգավորում՝ հաստատումը ամբողջ ֆակուլտետով, թե ամեն կուրս առանձին։
    // 3. Կուրսի քննագրաֆիկի կարգավիճակը։ Տող չունեցող կուրսը սևագիր է, ուստի
    //    արդեն եղած բոլոր քննագրաֆիկները փակ են դրսի դիտողների համար՝ մինչև հրապարակումը։
    // 4. Շղթայի պատմությունը՝ ով, երբ, ինչ արեց և ինչ նշում թողեց։
    sql: `
      CREATE TABLE users_new (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        position TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ACADEMIC_STAFF', 'PRORECTOR', 'ADMIN')),
        permissions TEXT NOT NULL DEFAULT '[]',
        faculty_id TEXT REFERENCES faculties(id) ON DELETE SET NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO users_new (id, username, display_name, position, password_hash, role, permissions, faculty_id, is_active, created_at, updated_at)
        SELECT id, username, display_name, position, password_hash, role, permissions, faculty_id, is_active, created_at, updated_at
        FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;

      ALTER TABLE faculties ADD COLUMN exam_approval_mode TEXT NOT NULL DEFAULT 'faculty';

      CREATE TABLE cohort_exam_approvals (
        cohort_id TEXT PRIMARY KEY REFERENCES cohorts(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'reviewed', 'approved', 'published')),
        unlock_note TEXT NOT NULL DEFAULT '',
        unlock_by TEXT NOT NULL DEFAULT '',
        unlock_at TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE exam_approval_events (
        id TEXT PRIMARY KEY,
        faculty_id TEXT NOT NULL REFERENCES faculties(id) ON DELETE CASCADE,
        cohort_id TEXT REFERENCES cohorts(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        to_status TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_exam_approval_events_faculty ON exam_approval_events (faculty_id, created_at);
    `,
  },
  {
    version: 27,
    name: 'change-log-faculty-index',
    // «Փոփոխությունների պատմությունը» ֆակուլտետի ադմինի համար ֆիլտրվում է
    // faculty_id-ով. առանց ինդեքսի այդ դիտումը զննում էր ամբողջ աղյուսակը։
    // «IF NOT EXISTS»-ը դիտմամբ չկա. եթե ինդեքսն արդեն կա, կրկնակի կիրառումը
    // պետք է սխալ տա, ոչ թե լուռ անցնի (տե՛ս database-copy թեստը)։ Հին, թերի
    // բազաներում change_log-ը կարող է բացակայել, ուստի այն ստուգվում է նախապես։
    run: (db) => {
      const exists = db.get<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'change_log'")
      if (!exists) return
      db.exec('CREATE INDEX idx_change_log_faculty ON change_log (faculty_id, created_at DESC)')
    },
  },
  {
    version: 28,
    name: 'revoked-tokens',
    // «Ելք» սեղմելիս token-ը չեղարկվում է նաև սերվերում. եթե այն ինչ-որ կերպ
    // պատճենվել էր (օր.՝ ընդհանուր համակարգչից), այլևս չի աշխատի։ Պահվում է
    // միայն token-ի հեշը և ժամկետը. ժամկետանց տողերը ջնջվում են ինքնաշխատ։
    sql: `
      CREATE TABLE revoked_tokens (
        token_hash TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX idx_revoked_tokens_expires ON revoked_tokens (expires_at);
    `,
  },
  {
    version: 30,
    name: 'room-active-flag',
    // Լսարանի նշանը «Տեղեկատու»-ում. չնշվածը մնում է ցուցակում, բայց դաս
    // լրացնելիս և «Ազատ լսարաններ»-ում չի երևում։ Նախապես չնշված են միայն այն
    // դահլիճները, որտեղ դաս չի լինում (օգտատիրոջ որոշումը, 2026-12-27)։
    run: (db) => {
      const exists = db.get<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'catalog_items'")
      if (!exists) return
      db.exec('ALTER TABLE catalog_items ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1')
      db.run(
        `UPDATE catalog_items SET is_active = 0
         WHERE type = 'room' AND name IN ('Նիստերի դահլիճ', 'Կենտրոնական դահլիճ', 'Tempus', 'Tempus (Փոքր սրահ)')`,
      )
    },
  },
]

/** Կոդի իմացած վերջին միգրացիայի համարը (կառուցվածքի և տվյալների միգրացիաները մեկ շարքում են)։ */
export const latestMigrationVersion = (dataMigrations: Migration[] = []): number =>
  Math.max(0, ...[...MIGRATIONS, ...dataMigrations].map((migration) => migration.version))

/**
 * Կիրառում է դեռ չկիրառված միգրացիաները՝ ըստ տարբերակի։ Տվյալների միգրացիաները
 * (օր.՝ տեղեկատուի թարմացում) փոխանցվում են դրսից, որպեսզի core-ը կախված չլինի մոդուլներից։
 */
export const runMigrations = (db: Database, dataMigrations: Migration[] = []): void => {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)')
  const applied = new Set(db.all<{ version: number }>('SELECT version FROM schema_migrations').map((row) => row.version))

  const all = [...MIGRATIONS, ...dataMigrations].sort((a, b) => a.version - b.version)
  for (const migration of all) {
    if (applied.has(migration.version)) continue
    db.transaction(() => {
      if (migration.sql) db.exec(migration.sql)
      migration.run?.(db)
      db.run(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        migration.version,
        migration.name,
        new Date().toISOString(),
      )
    })
    console.log(`[DB] Կիրառվեց միգրացիա #${migration.version} (${migration.name})`)
  }
}
