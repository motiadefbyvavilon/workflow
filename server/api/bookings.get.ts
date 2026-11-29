// GET /api/bookings — список броней с фильтром по ресурсу и периоду.
// Период открытый: отдаём брони, ПЕРЕСЕКАЮЩИЕСЯ с [from, to] (полуинтервалы,
// стык границ попадает в выборку) — этого достаточно для календаря занятости.
import { z } from 'zod'

const querySchema = z.object({
  resource_id: z.coerce.number().int().positive().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
})

function isoOrNothing(value: string | undefined, label: string): string | undefined {
  if (value === undefined || value === '') return undefined
  if (Number.isNaN(Date.parse(value))) {
    throw createError({ statusCode: 400, statusMessage: `Параметр ${label} — невалидная дата (ожидается ISO)` })
  }
  return new Date(value).toISOString()
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const parsed = querySchema.safeParse(getQuery(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Невалидные параметры запроса',
      data: { issues: parsed.error.issues },
    })
  }

  const db = await getDb()
  const items = await listBookings(db, {
    resourceId: parsed.data.resource_id,
    from: isoOrNothing(parsed.data.from, 'from'),
    to: isoOrNothing(parsed.data.to, 'to'),
  })
  return { items }
})
