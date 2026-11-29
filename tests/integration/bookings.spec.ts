// Интеграция (по образцу auth-password.spec.ts): репозиторий бронирования
// против настоящего PostgreSQL (PGlite, in-memory). Таблицы создаём
// минимально — DDL из server/utils/db.ts сюда не экспортирован.
// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import {
  createBooking,
  findBookingById,
  findConflicts,
  listBookings,
  notifyBookingParticipants,
} from '../../server/utils/bookingRepo'

let db: PGlite

const RESOURCE_ID = 1
const USER_ID = 1
const D = (day: string, time: string) => `2026-12-${day}T${time}:00.000Z`

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE TABLE users (
      id serial PRIMARY KEY,
      name text NOT NULL,
      email text NOT NULL
    );
    CREATE TABLE resources (
      id serial PRIMARY KEY,
      name text NOT NULL,
      type text NOT NULL DEFAULT 'other',
      description text,
      responsible text
    );
    CREATE TABLE bookings (
      id serial PRIMARY KEY,
      resource_id int NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
      title text NOT NULL,
      start_at timestamptz NOT NULL,
      end_at timestamptz NOT NULL,
      participants text[] NOT NULL DEFAULT '{}',
      created_by int NOT NULL REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (end_at > start_at)
    );
    CREATE TABLE notifications (
      id serial PRIMARY KEY,
      email text NOT NULL,
      text text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      read boolean NOT NULL DEFAULT false
    );
  `)
  await db.query("INSERT INTO users (name, email) VALUES ('Марина Зайцева', 'admin@octagon.local')")
  await db.query(
    "INSERT INTO resources (name, type, description, responsible) VALUES ('Переговорная «Орбита»', 'meeting_room', '6 мест', 'Марина Зайцева')",
  )
})

afterAll(async () => {
  await db.close()
})

describe('createBooking', () => {
  it('создаёт бронь и возвращает её с JOIN-именами ресурса и автора', async () => {
    const result = await createBooking(db, {
      resourceId: RESOURCE_ID,
      title: 'Планёрка команды',
      startAt: D('01', '10:00'),
      endAt: D('01', '11:00'),
      participants: ['a@test.ru', 'b@test.ru'],
      createdBy: USER_ID,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.booking.id).toBeGreaterThan(0)
    expect(result.booking.resource_name).toBe('Переговорная «Орбита»')
    expect(result.booking.creator_name).toBe('Марина Зайцева')
    expect(result.booking.start_at).toBe(D('01', '10:00'))
    expect(result.booking.end_at).toBe(D('01', '11:00'))
    expect(result.booking.participants).toEqual(['a@test.ru', 'b@test.ru'])
  })

  it('отклоняет пересечение: 409-ветка со списком конфликтов', async () => {
    const result = await createBooking(db, {
      resourceId: RESOURCE_ID,
      title: 'Стендап',
      startAt: D('01', '10:30'),
      endAt: D('01', '11:30'),
      participants: [],
      createdBy: USER_ID,
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.conflicts).toHaveLength(1)
    expect(result.conflicts[0]?.title).toBe('Планёрка команды')
  })

  it('стык границ (11:00–12:00 после 10:00–11:00) — НЕ конфликт', async () => {
    const result = await createBooking(db, {
      resourceId: RESOURCE_ID,
      title: 'Синк по релизу',
      startAt: D('01', '11:00'),
      endAt: D('01', '12:00'),
      participants: [],
      createdBy: USER_ID,
    })
    expect(result.ok).toBe(true)
  })

  it('брони другого ресурса не мешают', async () => {
    await db.query("INSERT INTO resources (name, type) VALUES ('Проектор', 'equipment')")
    await createBooking(db, {
      resourceId: 2,
      title: 'Презентация',
      startAt: D('01', '10:15'),
      endAt: D('01', '10:45'),
      participants: [],
      createdBy: USER_ID,
    })
    const conflicts = await findConflicts(db, RESOURCE_ID, D('01', '10:15'), D('01', '10:45'))
    expect(conflicts.map((c) => c.title)).toEqual(['Планёрка команды'])
  })
})

describe('listBookings', () => {
  it('фильтр по ресурсу и периоду: отдаёт пересекающиеся брони', async () => {
    const items = await listBookings(db, { resourceId: RESOURCE_ID, from: D('01', '10:45'), to: D('01', '11:15') })
    expect(items.map((b) => b.title)).toEqual(['Планёрка команды', 'Синк по релизу'])
  })

  it('без фильтров — все брони по возрастанию start_at', async () => {
    const items = await listBookings(db, {})
    expect(items.length).toBe(3)
    expect(items[0]?.start_at).toBe(D('01', '10:00'))
  })
})

describe('findBookingById', () => {
  it('находит бронь с JOIN-полями', async () => {
    const created = await createBooking(db, {
      resourceId: RESOURCE_ID,
      title: 'Ретро',
      startAt: D('03', '09:00'),
      endAt: D('03', '10:00'),
      participants: [],
      createdBy: USER_ID,
    })
    if (!created.ok) throw new Error('не удалось создать бронь')
    const found = await findBookingById(db, created.booking.id)
    expect(found?.title).toBe('Ретро')
    expect(found?.resource_name).toBe('Переговорная «Орбита»')
  })

  it('несуществующий id → null', async () => {
    expect(await findBookingById(db, 9999)).toBeNull()
  })
})

describe('notifyBookingParticipants', () => {
  it('ставит в очередь по уведомлению на каждого участника', async () => {
    const created = await createBooking(db, {
      resourceId: RESOURCE_ID,
      title: 'Демо для заказчика',
      startAt: D('04', '14:00'),
      endAt: D('04', '15:00'),
      participants: ['x@test.ru', 'y@test.ru', 'z@test.ru'],
      createdBy: USER_ID,
    })
    if (!created.ok) throw new Error('не удалось создать бронь')

    const count = await notifyBookingParticipants(db, created.booking)
    expect(count).toBe(3)

    const { rows } = await db.query<{ email: string; text: string; read: boolean }>(
      'SELECT email, text, read FROM notifications ORDER BY id',
    )
    const emails = rows.slice(-3).map((r) => r.email)
    expect(emails).toEqual(['x@test.ru', 'y@test.ru', 'z@test.ru'])
    expect(rows[rows.length - 1]?.text).toContain('Переговорная «Орбита»')
    expect(rows[rows.length - 1]?.text).toContain('Демо для заказчика')
    expect(rows[rows.length - 1]?.read).toBe(false)
  })
})
