// Репозиторий домена «Бронирование ресурсов»: выборки и правила создания
// броней. Точная проверка пересечений — через чистую shared-функцию
// overlaps() (полуинтервалы [start, end), стык границ — не конфликт);
// SQL используется только для грубого отсева кандидатов по индексу.
// PGlite импортирован как type-only: модуль тестируется интеграционными
// тестами со своей in-memory БД (по образцу уровня 5).
import type { PGlite } from '@electric-sql/pglite'
import { overlaps, type ApiBooking, type ApiResource } from '#shared/booking'

const BOOKING_SELECT = `
  SELECT b.id, b.resource_id, r.name AS resource_name, b.title,
         b.start_at, b.end_at, b.participants, b.created_by,
         u.name AS creator_name, b.created_at
  FROM bookings b
  JOIN resources r ON r.id = b.resource_id
  JOIN users u ON u.id = b.created_by
`

type BookingRow = Omit<ApiBooking, 'start_at' | 'end_at' | 'created_at'> & {
  start_at: string | Date
  end_at: string | Date
  created_at: string | Date
}

/** Нормализация timestamptz (PGlite отдаёт 'YYYY-MM-DD HH:MM:SS+TZ')
 *  в ISO-строку — сравнения и ICS работают с точными мгновениями. */
function toIso(value: string | Date): string {
  if (value instanceof Date) return value.toISOString()
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const ms = Date.parse(normalized)
  if (Number.isNaN(ms)) throw new Error(`Невалидная дата из БД: ${value}`)
  return new Date(ms).toISOString()
}

function mapBooking(row: BookingRow): ApiBooking {
  return {
    ...row,
    start_at: toIso(row.start_at),
    end_at: toIso(row.end_at),
    created_at: toIso(row.created_at),
  }
}

export interface BookingFilter {
  resourceId?: number
  /** ISO; брони, пересекающиеся с [from, to], включая стыки */
  from?: string
  to?: string
}

/** Список броней с фильтром по ресурсу и периоду (для календаря занятости) */
export async function listBookings(db: PGlite, filter: BookingFilter): Promise<ApiBooking[]> {
  const where: string[] = []
  const params: unknown[] = []
  if (filter.resourceId !== undefined) {
    params.push(filter.resourceId)
    where.push(`b.resource_id = $${params.length}`)
  }
  if (filter.from) {
    params.push(filter.from)
    where.push(`b.end_at > $${params.length}`)
  }
  if (filter.to) {
    params.push(filter.to)
    where.push(`b.start_at < $${params.length}`)
  }
  const sql = `${BOOKING_SELECT}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY b.start_at ASC`
  const { rows } = await db.query<BookingRow>(sql, params)
  return rows.map(mapBooking)
}

export async function findResource(db: PGlite, id: number): Promise<ApiResource | null> {
  const { rows } = await db.query<ApiResource>('SELECT id, name, type, description, responsible FROM resources WHERE id = $1', [id])
  return rows[0] ?? null
}

/** Брони ресурса, пересекающиеся с [startAt, endAt) — кандидаты отсеяны
 *  в SQL по индексу, точная проверка — shared overlaps() (стык не конфликт) */
export async function findConflicts(
  db: PGlite,
  resourceId: number,
  startAt: string,
  endAt: string,
  excludeId?: number,
): Promise<ApiBooking[]> {
  const params: unknown[] = [resourceId, startAt, endAt]
  let sql = `${BOOKING_SELECT} WHERE b.resource_id = $1 AND b.start_at < $3 AND b.end_at > $2`
  if (excludeId !== undefined) {
    params.push(excludeId)
    sql += ` AND b.id <> $${params.length}`
  }
  const { rows } = await db.query<BookingRow>(sql, params)
  return rows.filter((r) => overlaps(r.start_at, r.end_at, startAt, endAt)).map(mapBooking)
}

/** Бронь по id (с JOIN-именами ресурса и автора) или null */
export async function findBookingById(db: PGlite, id: number): Promise<ApiBooking | null> {
  const { rows } = await db.query<BookingRow>(`${BOOKING_SELECT} WHERE b.id = $1`, [id])
  const row = rows[0]
  return row ? mapBooking(row) : null
}

export interface CreateBookingInput {
  resourceId: number
  title: string
  startAt: string // ISO
  endAt: string // ISO
  participants: string[]
  createdBy: number
}

export type CreateBookingResult =
  | { ok: true; booking: ApiBooking }
  | { ok: false; conflicts: ApiBooking[] }

/** Создание брони с проверкой конфликта. Конфликт — не исключение, а
 *  ветка результата: endpoint превращает её в 409 со списком мешающих броней. */
export async function createBooking(db: PGlite, input: CreateBookingInput): Promise<CreateBookingResult> {
  const conflicts = await findConflicts(db, input.resourceId, input.startAt, input.endAt)
  if (conflicts.length > 0) return { ok: false, conflicts }

  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO bookings (resource_id, title, start_at, end_at, participants, created_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [input.resourceId, input.title, input.startAt, input.endAt, input.participants, input.createdBy],
  )
  const created = rows[0]
  if (!created) throw new Error('INSERT bookings не вернул строку')
  const { rows: joinRows } = await db.query<BookingRow>(`${BOOKING_SELECT} WHERE b.id = $1`, [created.id])
  const booking = joinRows[0]
  if (!booking) throw new Error('Созданная бронь не найдена')
  return { ok: true, booking: mapBooking(booking) }
}

const INTERVAL_FMT = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
})

/** Внутреннее уведомление участникам брони (таблица notifications;
 *  реальная почта за пределами модуля — здесь только запись в очередь).
 *  Возвращает число созданных уведомлений. */
export async function notifyBookingParticipants(db: PGlite, booking: ApiBooking): Promise<number> {
  const start = INTERVAL_FMT.format(new Date(booking.start_at))
  const end = INTERVAL_FMT.format(new Date(booking.end_at))
  const text = `Бронирование подтверждено: ${booking.resource_name ?? 'ресурс'} «${booking.title}», ${start}–${end}.`
  for (const email of booking.participants) {
    await db.query('INSERT INTO notifications (email, text) VALUES ($1, $2)', [email, text])
  }
  return booking.participants.length
}
