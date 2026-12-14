import type { ExamStatus } from '../exam-approvals/exam-approvals.constants.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import type { Faculty } from '../faculties/faculties.types.ts'
import type { ExamForm, ExamKind } from './exams.constants.ts'

/** Քննագրաֆիկի մեկ գրառում։ */
export interface Exam {
  id: string
  cohortId: string
  /** Կուրսի հոսքը. null՝ երբ քննությունը վերաբերում է ամբողջ կուրսին։ */
  streamId: string | null
  /** Հոսքի խումբը. null՝ երբ վերաբերում է ամբողջ հոսքին։ */
  groupId: string | null
  subject: string
  lecturer: string
  /** Սեմինարավարը՝ պաշտոնական ձևի 8-րդ սյունակը։ */
  assistant: string
  /** Երկրորդ սեմինարավարը՝ 9-րդ սյունակը։ Հաճախ դատարկ է։ */
  assistant2: string
  room: string
  /** Ամսաթիվը՝ YYYY-MM-DD։ */
  date: string
  /** Սկիզբը՝ HH:MM (24-ժամյա)։ */
  startTime: string
  endTime: string
  kind: ExamKind
  /** Քննության ձևը՝ բանավոր, գրավոր կամ համակարգչային։ */
  form: ExamForm
  /** 1-ին լուծարքի օրը՝ YYYY-MM-DD։ Դատարկ՝ նշանակված չէ։ */
  retake1Date: string
  retake1Time: string
  retake2Date: string
  retake2Time: string
  note: string
  updatedAt: string
  updatedBy: string | null
}

export interface ExamInput {
  streamId: string | null
  groupId: string | null
  subject: string
  lecturer: string
  assistant: string
  assistant2: string
  room: string
  date: string
  startTime: string
  endTime: string
  kind: ExamKind
  form: ExamForm
  retake1Date: string
  retake1Time: string
  retake2Date: string
  retake2Time: string
  note: string
}

/** Հանրային ընթերցման պատասխանը՝ դասացուցակի ձևաչափով։ */
export interface CohortExams {
  faculty: Faculty
  cohort: Cohort
  exams: Exam[]
  /** Դասացուցակում յուրաքանչյուր առարկան դասավանդողները՝ ձևի առաջարկների համար։ */
  subjectLecturers: { subject: string; lecturers: string[] }[]
  /**
   * Կուրսի կանոնները՝ վանդակի պատուհանի հուշումների համար։ Ստուգումը միշտ
   * սերվերում է. սա միայն նախապես ցույց է տալիս, թե որ օրերն են փակ։
   */
  rules: {
    /** Առկա բակալավրիատ՝ մեկ օր հանգիստ բոլոր քննությունների միջև։ */
    restDays: boolean
    /** Ընտրովի առարկաները՝ առարկայի բանալի → ընտրովի խմբի կոդ («կ5»)։ */
    electiveGroups: Record<string, string>
  }
  /** Հաստատման շղթայի քայլը։ */
  status: ExamStatus
  /** Այս օգտատերը կարո՞ղ է հիմա խմբագրել տողերը (կախված է քայլից և դերից)։ */
  canEdit: boolean
}

/** Քննագրաֆիկի գրառումը՝ ֆակուլտետի/կուրսի համատեքստով (բախումների համար)։ */
export interface ExamWithContext extends Exam {
  facultyId: string
  facultyName: string
  cohortName: string
  streamName: string | null
  /** Խմբի անվանումը՝ պաշտոնական աղյուսակի «Խումբը» սյունակի համար։ */
  groupName: string | null
  /** Կրթական ծրագիրը՝ կուրսի կարգավորումներից։ */
  programName: string
}

export interface ExamLocation {
  examId: string
  facultyId: string
  facultyName: string
  cohortId: string
  cohortName: string
  streamId: string | null
  streamName: string | null
  subject: string
  lecturer: string
  room: string
  date: string
  startTime: string
  endTime: string
}

/** Նույն դասախոսը կամ լսարանը նույն ժամին արդեն զբաղված է (նույն ֆակուլտետում)։ */
export interface ExamConflict {
  kind: 'lecturer' | 'room'
  name: string
  date: string
  startTime: string
  endTime: string
  /** Դասերի բախումների պես՝ false՝ երկու տարբեր գրառումների միջև։ */
  isInternal: boolean
  locations: ExamLocation[]
}

export interface ExamConflictDetails {
  conflicts: ExamConflict[]
}
