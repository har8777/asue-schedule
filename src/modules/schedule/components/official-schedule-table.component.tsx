import { MoveHorizontal } from 'lucide-react'
import { Fragment, useMemo, useRef, type CSSProperties } from 'react'
import { useSettings } from '../../settings/settings.context'
import { AsueLetterhead } from './asue-letterhead.component'
import { ScheduleSignatures } from './schedule-signatures.component'
import { subjectWithoutGroup } from '../../curriculum/curriculum.utils'
import { cn } from '../../common/utils/classnames'
import { splitLecturerName } from '../lecturer-name'
import { useLecturerNameWidth } from '../hooks/use-lecturer-name-width'
import { buildDocumentSubtitle, buildOfficialSheet, formatSheetDay } from '../schedule.official'
import { lessonKeyId, resolveSlotLabel } from '../schedule.utils'
import type { SlotKey } from '../schedule.constants'
import type { Cohort, Lesson, LessonKey } from '../schedule.types'

/**
 * Պաշտոնական դասացուցակի վերնագրերի գույնը՝ թղթային ձևի բորդոն։ Ֆիքսված է,
 * որ կայքի հիմնական գույնը (brand) փոխելիս փաստաթուղթը (էկրան, PDF, տպում) չփոխվի։
 */
const OFFICIAL_HEAD = 'bg-[#82181a] text-white'

/** Վանդակի ներսի տեղը (առանց px-1 լուսանցքների և եզրագծի), որի մեջ տողադարձվում է դասախոսի անունը։ */
const LECTURER_TEXT_WIDTH = 'calc(var(--official-lecturer-col) - 9px)'

/** Դասախոսի անունը. «Ազգանուն Անուն»-ը չի բաժանվում, հայրանունը կարող է իջնել հաջորդ տող։ */
const LecturerName = ({ name, isMeasured }: { name: string; isMeasured?: boolean }) =>
  splitLecturerName(name).map((chunk, index) => (
    <Fragment key={index}>
      {index > 0 && ' '}
      <span data-lecturer-name={isMeasured || undefined} className="whitespace-nowrap">
        {chunk}
      </span>
    </Fragment>
  ))

/**
 * Լսարանները՝ դասախոսի անվան ճիշտ դիմաց, տողի մեջտեղում։ Ամեն լսարան ստանում է իր
 * դասախոսի անվան բարձրությունը (նույն լայնությամբ, անտեսանելի անունով), ուստի
 * համընկնում է նաև տպելիս և PDF-ում։ Եթե լսարանը մեկն է կամ լսարանները դասախոսներից
 * շատ են, կանգնում են բոլոր անունների ընդհանուր մեջտեղում։
 */
const RoomList = ({ rooms, lecturers }: { rooms: string[]; lecturers: string[] }) => {
  if (rooms.length === 0) return null
  const isPaired = rooms.length > 1 && rooms.length <= lecturers.length
  const groups = isPaired
    ? lecturers.map((lecturer, index) => ({ names: [lecturer], rooms: rooms.slice(index, index + 1) }))
    : [{ names: lecturers, rooms }]
  return groups.map((group, index) => (
    <div key={index} className="grid grid-cols-[minmax(0,1fr)] items-center overflow-hidden">
      <div aria-hidden="true" className="invisible text-left [grid-area:1/1]" style={{ width: LECTURER_TEXT_WIDTH }}>
        {group.names.map((name) => (
          <div key={name}>
            <LecturerName name={name} />
          </div>
        ))}
      </div>
      <div className="[grid-area:1/1]">
        {group.rooms.map((name) => (
          <div key={name}>{name}</div>
        ))}
      </div>
    </div>
  ))
}

interface OfficialScheduleTableProps {
  cohort: Cohort
  lessons: Map<string, Lesson>
  facultyName: string
  /** Ֆակուլտետի կարճ անունը՝ հոսքերի վերնագրերի համար (օր.՝ «Կառավարման»)։ */
  facultyShortName?: string
  /** Ֆակուլտետի դեկանի անունը՝ ստորագրության տողի համար։ */
  deanName?: string
  /** Ֆակուլտետի դեկանի ստորագրությունը՝ data URL։ */
  deanSignature?: string
  isEditable?: boolean
  onCellClick?: (key: LessonKey, lesson: Lesson | undefined) => void
  /**
   * «Ժամ» վանդակի սեղմում (միայն «Դասաժամերի ժամերի փոփոխում» թույլտվությամբ)։
   * `daySlots`՝ այդ օրվա բոլոր դասաժամերը՝ աղյուսակի հերթականությամբ։
   */
  onSlotClick?: (day: string, slot: SlotKey, daySlots: SlotKey[]) => void
}

// break-words. երկար բառը (օր.՝ ազգանուն) չի դուրս գալիս հարևան վանդակ
const cell = 'border border-slate-400 px-1 py-0.5 align-middle break-words dark:border-slate-500'
const head =
  'overflow-hidden border border-slate-400 px-0.5 py-1 text-center align-middle text-[9px] leading-tight font-bold break-words dark:border-slate-500'
/** Դատարկ վանդակի ֆոնը (նշանակված դասը՝ սպիտակ)։ */
const EMPTY_CELL_BG = 'bg-[#c2c1c7]'
const FILLED_CELL_BG = 'bg-white dark:bg-slate-950'
/**
 * Վանդակի նվազագույն բարձրությունը՝ ՀՊՏՀ-ի ձևաթղթի տեսքը պահելու համար։ Տողերը
 * նույն չափի են, երբ բովանդակությունը կարճ է, և մեծանում են, երբ պետք է։
 *
 * Նախկինում այստեղ կար ֆիքսված `h-10 overflow-hidden`, և երբ դասախոսները մեկից
 * ավելի էին (կամ անունը երկար էր ու տողադարձվում էր), մնացածը **պարզապես
 * կտրվում էր** և չէր երևում ո՛չ էկրանին, ո՛չ տպելիս։
 */
const CELL_BOX = 'min-h-10 leading-[1.3]'

/**
 * Սյունակների լայնությունները։ «Ժամ», «Դասախոսներ» և «Լսարան» սյունակները հոսքի
 * լայնության բաժիններ են, «Առարկան» ստանում է մնացածը։ «Դասախոսներ»-ը երբեք չի
 * նեղանում կուրսի ամենաերկար «Ազգանուն Անուն»-ից, և նույն թիվը գործում է բոլոր
 * հոսքերում, ուստի հոսքերը միշտ հավասար են իրար։
 */
const DAY_COLUMN_WIDTH = 3.5
const SLOT_SHARE = 0.12
const LECTURER_SHARE = 0.3
const ROOM_SHARE = 0.16
/** Վանդակի ներքին լուսանցքները (px-1 × 2) և եզրագիծը՝ անվան լայնությանը գումարվող։ */
const LECTURER_CELL_EXTRA_PX = 10
/** «Առարկա» սյունակի նվազագույնը. սրանից նեղ էջում աղյուսակը սահում է կողք։ */
const MIN_SUBJECT_WIDTH_PX = 110
/** A4 հորիզոնական էջի օգտագործելի լայնությունը տպելիս (@page 8mm լուսանցքով և էջի ներքին լուսանցքներով)։ */
const PRINT_WIDTH_PX = 1000

/**
 * Նեղ էկրանին (հեռախոս, պլանշետ) աղյուսակը չի սեղմվում էկրանի լայնությամբ.
 * ամեն հոսք ստանում է առնվազն այսքան պիքսել, իսկ մնացածը նայվում է կողք
 * սահեցնելով։ Համակարգչում, տպելիս և PDF-ում ձևը նույնն է (տե՛ս index.css)։
 */
const MIN_STREAM_WIDTH_PX = 300
const MIN_DAY_COLUMN_PX = 28

/**
 * Պաշտոնական դասացուցակ՝ թղթային ձևաչափով. վերնագիր, հաստատման դաշտ, օրերը
 * ուղղահայաց ձախ սյունակում, հոսքերը՝ «Ժամ / Առարկա / Դասախոսներ / Լսարան»
 * սյունակներով, և ներքևում՝ ստորագրությունների տողերը։
 *
 * Աղյուսակը `table-fixed` է՝ ֆիքսված սյուներով, որպեսզի բոլոր հոսքերի սյուները
 * նույն լայնության լինեն (բովանդակությունը չի լայնացնում սյունը), իսկ վանդակների
 * բարձրությունը նույնն է բոլոր տողերում։
 */
export const OfficialScheduleTable = ({
  cohort,
  lessons,
  facultyName,
  facultyShortName,
  deanName,
  deanSignature,
  isEditable,
  onCellClick,
  onSlotClick,
}: OfficialScheduleTableProps) => {
  const { settings } = useSettings()
  // Աղյուսակի կառուցվածքը կախված է միայն կուրսից և դասերից. ամեն render-ի
  // վերահաշվելը ավելորդ է (էջը render է լինում նաև toast-ից, մուտքագրումից)։
  const days = useMemo(() => buildOfficialSheet(cohort, lessons), [cohort, lessons])
  const lessonAt = (key: LessonKey) => lessons.get(lessonKeyId(key))
  const streams = cohort.settings.streams
  const subtitle = buildDocumentSubtitle({ facultyName, settings, cohort })
  const streamWidth = (100 - DAY_COLUMN_WIDTH) / Math.max(streams.length, 1)

  const tableRef = useRef<HTMLTableElement>(null)
  const lecturerWidth = useLecturerNameWidth(tableRef, days) + LECTURER_CELL_EXTRA_PX
  // Ամենափոքր լայնությունը, որի դեպքում անուններն ու առարկաները տեղավորվում են
  const fitStreamWidth = (lecturerWidth + MIN_SUBJECT_WIDTH_PX) / (1 - SLOT_SHARE - ROOM_SHARE)
  const fitWidth = Math.ceil((streams.length * fitStreamWidth) / (1 - DAY_COLUMN_WIDTH / 100))
  const mobileWidth = MIN_DAY_COLUMN_PX + streams.length * MIN_STREAM_WIDTH_PX

  return (
    // overflow-x-auto՝ հեռախոսում վերնագիրը և ստորագրությունները ոլորվում են թերթի
    // ներսում (ինչպես քննագրաֆիկի թերթում), էջը չեն լայնացնում
    <div className="flex flex-col gap-3 overflow-x-auto text-slate-900 dark:text-slate-100">
      <AsueLetterhead subtitle={subtitle} />

      {streams.length > 1 && (
        <p className="print-hidden mb-1 flex items-center gap-1 text-[11px] text-slate-500 lg:hidden">
          <MoveHorizontal className="size-3.5" aria-hidden="true" />
          Մյուս հոսքերը տեսնելու համար աղյուսակը սահեցրեք կողք
        </p>
      )}
      <div
        className="print-table-wrapper official-table-scroll @container overflow-x-auto overscroll-x-contain"
        style={
          {
            '--official-table-fit': `${fitWidth}px`,
            '--official-print-zoom': Math.min(1, PRINT_WIDTH_PX / fitWidth).toFixed(4),
            '--official-lecturer-col': `max(${lecturerWidth}px, ${streamWidth * LECTURER_SHARE}cqw)`,
            '--official-table-min': `${Math.max(fitWidth, mobileWidth)}px`,
          } as CSSProperties
        }
      >
        <table ref={tableRef} className="w-full table-fixed border-collapse text-[10px]">
          <colgroup>
            <col style={{ width: `${DAY_COLUMN_WIDTH}%` }} />
            {streams.map((stream) => (
              <Fragment key={stream.id}>
                <col style={{ width: `${streamWidth * SLOT_SHARE}%` }} />
                <col />
                <col style={{ width: 'var(--official-lecturer-col)' }} />
                <col style={{ width: `${streamWidth * ROOM_SHARE}%` }} />
              </Fragment>
            ))}
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2} className={cn(head, OFFICIAL_HEAD)}>
                Օր
              </th>
              {streams.map((stream) => (
                <th key={stream.id} colSpan={4} className={cn(head, OFFICIAL_HEAD)}>
                  {[facultyShortName, cohort.name, stream.name].filter(Boolean).join(' ')}
                </th>
              ))}
            </tr>
            <tr>
              {streams.map((stream) => (
                <Fragment key={stream.id}>
                  <th className={cn(head, OFFICIAL_HEAD)}>Ժամ</th>
                  <th className={cn(head, OFFICIAL_HEAD)}>Առարկա</th>
                  <th className={cn(head, OFFICIAL_HEAD)}>Դասախոսներ</th>
                  <th className={cn(head, OFFICIAL_HEAD)}>Լսարան</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((block) =>
              block.rows.map((row, rowIndex) => (
                <tr key={`${block.day}-${row.slot}-${row.partIndex}`} className="bg-white dark:bg-slate-950">
                  {rowIndex === 0 && (
                    <td
                      rowSpan={block.rows.length}
                      className={cn(cell, 'bg-slate-50 p-0 text-center dark:bg-slate-900')}
                    >
                      <span className="inline-block text-[9px] font-bold whitespace-nowrap [writing-mode:vertical-rl] [transform:rotate(180deg)]">
                        {formatSheetDay(block.day)}
                      </span>
                    </td>
                  )}
                  {row.cells.map((slotCell, streamIndex) => {
                    const stream = streams[streamIndex]
                    // Հոսքերի և սյունակների քանակը միշտ համընկնում է. պաշտպանություն՝ ամեն դեպքի համար
                    if (!stream) return null
                    const key: LessonKey = { day: block.day as LessonKey['day'], slot: row.slot, streamId: stream.id }
                    const lesson = lessonAt(key)
                    const clickable = isEditable && onCellClick
                    const open = () => onCellClick?.(key, lesson)
                    const isFilled = Boolean(slotCell?.part)
                    const cellProps = clickable
                      ? {
                          onClick: open,
                          className: cn(
                            cell,
                            isFilled ? FILLED_CELL_BG : EMPTY_CELL_BG,
                            'cursor-pointer hover:bg-brand-50 dark:hover:bg-slate-800',
                          ),
                        }
                      : { className: cn(cell, isFilled ? FILLED_CELL_BG : EMPTY_CELL_BG) }
                    return (
                      <Fragment key={stream.id}>
                        {row.partIndex === 0 && (
                          <td
                            rowSpan={row.partCount}
                            className={cn(
                              cell,
                              'text-center font-semibold',
                              onSlotClick && 'cursor-pointer hover:bg-brand-50 dark:hover:bg-slate-800',
                            )}
                            onClick={
                              onSlotClick
                                ? () => onSlotClick(block.day, row.slot, [...new Set(block.rows.map((item) => item.slot))])
                                : undefined
                            }
                            title={onSlotClick ? 'Փոխել ժամը' : undefined}
                          >
                            {/* Ժամը (օր.՝ «16:00–17:20») տողադարձվում է միայն գծիկից, ոչ թե թվերի մեջտեղից */}
                            <div className={cn(CELL_BOX, '[overflow-wrap:normal]')}>
                              {resolveSlotLabel(cohort.settings, block.day, row.slot)}
                            </div>
                          </td>
                        )}
                        {slotCell && (
                          <>
                            <td rowSpan={slotCell.rowSpan} {...cellProps}>
                              <div className={CELL_BOX}>
                                {/* «/կN» կոդը ցուցակի համար է, ձևաթղթում երևում է մաքուր անունը */}
                                {slotCell.part?.subject
                                  ? subjectWithoutGroup(slotCell.part.subject)
                                  : clickable && <span className="print-hidden text-slate-300">+</span>}
                              </div>
                            </td>
                            <td rowSpan={slotCell.rowSpan} {...cellProps}>
                              <div className={CELL_BOX}>
                                {slotCell.part?.lecturers.map((name) => (
                                  <div key={name}>
                                    <LecturerName name={name} isMeasured />
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td rowSpan={slotCell.rowSpan} {...cellProps} className={cn(cellProps.className, 'text-center')}>
                              <div className={CELL_BOX}>
                                {slotCell.part && (
                                  <RoomList rooms={slotCell.part.rooms} lecturers={slotCell.part.lecturers} />
                                )}
                              </div>
                            </td>
                          </>
                        )}
                      </Fragment>
                    )
                  })}
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>

      <ScheduleSignatures
        showSignatures={settings.showSignatures}
        lines={[
          {
            label: settings.partTimeHeadLabel,
            name: settings.partTimeHeadName,
            signature: settings.partTimeHeadSignature,
            show: settings.showPartTimeHeadSignature,
          },
          {
            label: `${facultyName}ի դեկան`,
            name: deanName ?? '',
            signature: deanSignature,
            show: settings.showDeanSignature,
          },
        ]}
      />
    </div>
  )
}
