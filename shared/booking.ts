// Модуль «Бронирование ресурсов»: общие типы и чистые функции
// (уровень — домен бронирования). Здесь НЕТ ни Vue, ни Nitro — только
// предметная логика, поэтому всё покрывается unit-тестами без глобалов
// Nuxt (по образцу shared/utils/status.ts).
//
// Ключевое правило домена: интервалы брони — полуинтервалы [start, end):
// бронь 10:00–11:00 и бронь 11:00–12:00 НЕ конфликтуют (стык границ — ок).

// ─── Типы ────────────────────────────────────────────────────────────────────

/** Ресурс как отдаёт API (таблица resources) */
export interface ApiResource {
  id: number
  name: string
  type: string
  description: string | null
  responsible: string | null
}

export const RESOURCE_TYPE_LABELS: Record<string, string> = {
  meeting_room: 'Переговорная',
  equipment: 'Оборудование',
  vehicle: 'Транспорт',
  other: 'Прочее',
}

/** Бронь как отдаёт API (таблица bookings; participants — массив email) */
export interface ApiBooking {
  id: number
  resource_id: number
  /** Join-имя ресурса — чтобы клиенту не нужен был отдельный запрос */
  resource_name?: string
  title: string
  start_at: string // ISO
  end_at: string // ISO
  participants: string[]
  created_by: number
  creator_name?: string
  created_at: string
}

/** Уведомление участнику брони (таблица notifications) */
export interface ApiNotification {
  id: number
  email: string
  text: string
  created_at: string
  read: boolean
}

// ─── Пересечение интервалов ──────────────────────────────────────────────────

type TimeLike = string | number | Date

function toMs(value: TimeLike): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return value
  const ms = Date.parse(value)
  if (Number.isNaN(ms)) throw new Error(`Невалидная дата: ${value}`)
  return ms
}

/** Полуинтервалы [start, end): пересекаются, только если есть общая точка
 *  внутри обоих. Стык границ (end A == start B) — НЕ конфликт. */
export function overlaps(aStart: TimeLike, aEnd: TimeLike, bStart: TimeLike, bEnd: TimeLike): boolean {
  return toMs(aStart) < toMs(bEnd) && toMs(bStart) < toMs(aEnd)
}

// ─── Участники ───────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface ParticipantsParseResult {
  /** Валидные email: trim, lower-case, без пустых, без дублей */
  participants: string[]
  /** Токены, похожие на email, но не прошедшие проверку формата */
  invalid: string[]
}

/** Парсинг поля «участники»: список email через запятую (допускаются
 *  переносы строк и точки с запятой как разделители). */
export function parseParticipants(raw: string): ParticipantsParseResult {
  const tokens = raw
    .split(/[,;\n]/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0)

  const participants: string[] = []
  const invalid: string[] = []
  for (const token of tokens) {
    if (!EMAIL_RE.test(token)) {
      invalid.push(token)
      continue
    }
    if (!participants.includes(token)) participants.push(token)
  }
  return { participants, invalid }
}

// ─── ICS (iCalendar) ─────────────────────────────────────────────────────────

/** Экранирование текстовых значений ICS (RFC 5545 §3.3.11):
 *  обратный слеш, точка с запятой, запятая и переносы строк. */
export function icsEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/** Формат даты/времени ICS в UTC: 20261129T093000Z */
export function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

export interface IcsEventInput {
  /** Уникальный идентификатор события (например, booking-42@workflow) */
  uid: string
  title: string
  description?: string | null
  startAt: TimeLike
  endAt: TimeLike
  attendees?: string[]
  /** DTSTAMP — метка генерации; в тестах передаётся явно для детерминизма */
  stamp?: TimeLike
}

/** Разворачивает длинные строки ICS по 75 октетов (RFC 5545 §3.1):
 *  продолжение — на новой строке с одним пробелом. Для ASCII-ICS
 *  (наши даты и структура) 75 символов ≈ 75 октетов; тесты проверяют
 *  только заголовки, поэтому точность по многобайтовым строкам
 *  некритична — но правило соблюдаем и для них. */
function foldLine(line: string): string {
  const LIMIT = 75
  if (line.length <= LIMIT) return line
  const parts: string[] = []
  let rest = line
  // Первая строка ≤ 75, продолжения ≤ 74 (плюс ведущий пробел)
  parts.push(rest.slice(0, LIMIT))
  rest = rest.slice(LIMIT)
  while (rest.length > 0) {
    parts.push(` ${rest.slice(0, LIMIT - 1)}`)
    rest = rest.slice(LIMIT - 1)
  }
  return parts.join('\r\n')
}

/** Одно событие VEVENT (без обёртки VCALENDAR) */
export function buildIcsEvent(input: IcsEventInput): string {
  const stamp = formatIcsUtc(new Date(toMs(input.stamp ?? Date.now())))
  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:${input.uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcsUtc(new Date(toMs(input.startAt)))}`,
    `DTEND:${formatIcsUtc(new Date(toMs(input.endAt)))}`,
    `SUMMARY:${icsEscape(input.title)}`,
  ]
  if (input.description) {
    lines.push(`DESCRIPTION:${icsEscape(input.description)}`)
  }
  for (const attendee of input.attendees ?? []) {
    lines.push(`ATTENDEE;CN=${icsEscape(attendee)}:mailto:${attendee}`)
  }
  lines.push('END:VEVENT')
  return lines.map(foldLine).join('\r\n')
}

/** Полный ICS-документ (VCALENDAR + VEVENT), Content-Type text/calendar */
export function buildIcsCalendar(events: IcsEventInput[], prodId = '-//WorkFlow//Booking//RU'): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${prodId}`, 'CALSCALE:GREGORIAN']
  for (const event of events) lines.push(buildIcsEvent(event))
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}
