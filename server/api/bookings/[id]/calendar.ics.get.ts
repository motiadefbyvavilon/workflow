// GET /api/bookings/:id/calendar.ics — ICS-экспорт одной брони (iCalendar).
// Content-Type text/calendar — файл открывается в Outlook/Google Календарь.
// Дата/время экспортируются в UTC (формат YYYYMMDDTHHMMSSZ).
// (Формат пути — по образцу /api/resources/:id/calendar.ics: суффикс .ics
// внутри имени параметра [id].ics ломает разбор radix3.)
import { buildIcsCalendar } from '#shared/booking'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Невалидный id брони' })
  }

  const db = await getDb()
  const booking = await findBookingById(db, id)
  if (!booking) {
    throw createError({ statusCode: 404, statusMessage: 'Бронь не найдена' })
  }

  setHeader(event, 'Content-Type', 'text/calendar; charset=utf-8')
  setHeader(event, 'Content-Disposition', `attachment; filename="booking-${booking.id}.ics"`)
  return buildIcsCalendar([
    {
      uid: `booking-${booking.id}@workflow`,
      title: booking.title,
      description: `Ресурс: ${booking.resource_name ?? booking.resource_id}. Организатор: ${booking.creator_name ?? ''}.`,
      startAt: booking.start_at,
      endAt: booking.end_at,
      attendees: booking.participants,
    },
  ])
})
