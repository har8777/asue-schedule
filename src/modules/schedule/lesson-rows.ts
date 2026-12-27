/**
 * Դասախոսների և լսարանների **տողերը** դասի պատուհանում։ Ամեն դաշտ իր տողն ունի,
 * և նույն տողի դասախոսն ու լսարանը դասացուցակում կանգնում են իրար դիմաց։ Ցուցակները
 * պահվում են առանց դատարկների, իսկ եթե մեջտեղում դատարկ դաշտ կա, պահվում են նաև
 * տողերի համարները (`lecturerRows`, `roomRows`)։ Առանց համարների՝ 1-ինը 1-ին տողում
 * է, 2-րդը՝ 2-րդում և այսպես շարունակ։
 */
export interface RowsPart {
  lecturers: string[]
  rooms: string[]
  lecturerRows?: number[]
  roomRows?: number[]
}

/** Դաշտերի արժեքները՝ դատարկ տողերը իրենց տեղում (վերջի դատարկները չկան)։ */
export const expandRows = (names: string[], rows: number[] | undefined): string[] => {
  if (!rows || rows.length !== names.length) return [...names]
  const result: string[] = []
  names.forEach((name, index) => {
    const row = rows[index] ?? index
    while (result.length < row) result.push('')
    result[row] = name
  })
  return result
}

/** Հակառակը. դատարկները հանվում են, տողերի համարները մնում են միայն, երբ պետք են։ */
export const compactRows = (fields: string[]): { names: string[]; rows?: number[] } => {
  const filled = fields.map((name, row) => ({ name: name.trim(), row })).filter((item) => item.name)
  const names = filled.map((item) => item.name)
  return filled.every((item, index) => item.row === index) ? { names } : { names, rows: filled.map((item) => item.row) }
}

/** Մասը դաշտերի արժեքներով → պահվող ձև։ */
export const compactPart = <T extends RowsPart>(part: T): T => {
  const { lecturerRows: _lecturerRows, roomRows: _roomRows, ...rest } = part
  const lecturers = compactRows(part.lecturers)
  const rooms = compactRows(part.rooms)
  return {
    ...rest,
    lecturers: lecturers.names,
    rooms: rooms.names,
    ...(lecturers.rows ? { lecturerRows: lecturers.rows } : {}),
    ...(rooms.rows ? { roomRows: rooms.rows } : {}),
  } as T
}

/** Պահված մասը → դաշտերի արժեքներ (դատարկները իրենց տեղում)։ */
export const expandPart = <T extends RowsPart>(part: T): T => {
  const { lecturerRows, roomRows, ...rest } = part
  return {
    ...rest,
    lecturers: expandRows(part.lecturers, lecturerRows),
    rooms: expandRows(part.rooms, roomRows),
  } as T
}

/** Դասացուցակի տողերը. դասախոսը և իր դիմացի լսարանը, ինչպես պատուհանում։ */
export const alignedRows = (part: RowsPart): { lecturer: string; room: string }[] => {
  const { lecturers, rooms } = expandPart(part)
  return Array.from({ length: Math.max(lecturers.length, rooms.length) }, (_, index) => ({
    lecturer: lecturers[index] ?? '',
    room: rooms[index] ?? '',
  })).filter((row) => row.lecturer || row.room)
}
