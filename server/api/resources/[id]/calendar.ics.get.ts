// GET /api/resources/:id/calendar.ics — ICS-расписание ресурса за период.
// Период — query from/to (ISO); по умолчанию — текущая неделя (пн–вс).
// Одно VEVENT на каждую бронь — файл подписывается на ресурс целиком.
import { buildIcsCalendar } from '#shared/booking'
import { z } from 'zod'

const querySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
})

/** Понедельник 00:00 локального времени для даты */
function mondayOf(d: Date): Date {
  const result = new Date(d)
  result.setHours(0, 0, 0, 0)
  const day = (result.getDay() + 6) % 7 // пн=0 … вс=6
  result.setDate(result.getDate() - day)
  return result
}

function isoParam(value: string | undefined, fallback: Date, label: string): string {
  if (value === undefined || value === '') return fallback.toISOString()
  const ms = Date.parse(value)
  if (Number.isNaN(ms)) {
    throw createError({ statusCode: 400, statusMessage: `Параметр ${label} — невалидная дата (ожидается ISO)` })
  }
  return new Date(ms).toISOString()
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Невалидный id ресурса' })
  }

  const parsed = querySchema.safeParse(getQuery(event))
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Невалидные параметры запроса' })
  }

  const db = await getDb()
  const resource = await findResource(db, id)
  if (!resource) {
    throw createError({ statusCode: 404, statusMessage: 'Ресурс не найден' })
  }

  const weekStart = mondayOf(new Date())
  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekEnd.getDate() + 7)
  const from = isoParam(parsed.data.from, weekStart, 'from')
  const to = isoParam(parsed.data.to, weekEnd, 'to')

  const items = await listBookings(db, { resourceId: id, from, to })
  setHeader(event, 'Content-Type', 'text/calendar; charset=utf-8')
  setHeader(event, 'Content-Disposition', `attachment; filename="resource-${resource.id}.ics"`)
  return buildIcsCalendar(
    items.map((b) => ({
      uid: `booking-${b.id}@workflow`,
      title: `${resource.name}: ${b.title}`,
      description: `Ресурс: ${resource.name}. Организатор: ${b.creator_name ?? ''}.`,
      startAt: b.start_at,
      endAt: b.end_at,
      attendees: b.participants,
    })),
  )
})
