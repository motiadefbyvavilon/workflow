// POST /api/bookings — создание брони ресурса.
// Доменные проверки (дублируют клиент — сервер источник истины):
//   невалидные даты / end <= start / бронь в прошлом / битые email → 400;
//   ресурса не существует → 400; пересечение с существующими бронями → 409
//   со списком мешающих броней (data.conflicts) для показа в форме.
// Успех → бронь создана, участникам поставлены внутренние уведомления.
import { z } from 'zod'
import { parseParticipants } from '#shared/booking'

const bodySchema = z.object({
  resource_id: z.number().int().positive('Укажите ресурс'),
  title: z.string().trim().min(3, 'Тема — минимум 3 символа').max(200, 'Тема слишком длинная'),
  start_at: z.string().min(1, 'Укажите время начала'),
  end_at: z.string().min(1, 'Укажите время окончания'),
  participants: z.string().max(2000).default(''),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Невалидное тело запроса',
      data: { issues: parsed.error.issues },
    })
  }

  const startMs = Date.parse(parsed.data.start_at)
  const endMs = Date.parse(parsed.data.end_at)
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw createError({ statusCode: 400, statusMessage: 'Невалидный формат даты/времени' })
  }
  if (endMs <= startMs) {
    throw createError({ statusCode: 400, statusMessage: 'Время окончания должно быть позже времени начала' })
  }
  if (startMs <= Date.now()) {
    throw createError({ statusCode: 400, statusMessage: 'Нельзя бронировать прошедшее время' })
  }

  const { participants, invalid } = parseParticipants(parsed.data.participants)
  if (invalid.length > 0) {
    throw createError({
      statusCode: 400,
      statusMessage: `Невалидные email участников: ${invalid.join(', ')}`,
      data: { invalid },
    })
  }

  const db = await getDb()
  const resource = await findResource(db, parsed.data.resource_id)
  if (!resource) {
    throw createError({ statusCode: 400, statusMessage: 'Такого ресурса не существует' })
  }

  const result = await createBooking(db, {
    resourceId: parsed.data.resource_id,
    title: parsed.data.title,
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(endMs).toISOString(),
    participants,
    createdBy: user.id,
  })

  if (!result.ok) {
    throw createError({
      statusCode: 409,
      statusMessage: `Время занято: ${result.conflicts.length} конфликтующих броней`,
      data: { conflicts: result.conflicts },
    })
  }

  await notifyBookingParticipants(db, result.booking)
  return result.booking
})
