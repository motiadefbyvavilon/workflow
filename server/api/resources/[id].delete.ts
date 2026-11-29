// DELETE /api/resources/:id — удаление ресурса. Брони удаляются каскадом
// (ON DELETE CASCADE), поэтому перед удалением проверяем, нет ли будущих
// броней: без такой защиты чужая активная бронь молча исчезнет → 409.
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Невалидный id ресурса' })
  }

  const db = await getDb()
  const existing = await findResource(db, id)
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Ресурс не найден' })
  }

  const now = new Date().toISOString()
  const { rows: future } = await db.query<{ n: number }>(
    'SELECT COUNT(*)::int AS n FROM bookings WHERE resource_id = $1 AND end_at > $2',
    [id, now],
  )
  if ((future[0]?.n ?? 0) > 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'У ресурса есть предстоящие брони — сначала отмените их',
    })
  }

  await db.query('DELETE FROM resources WHERE id = $1', [id])
  return { ok: true }
})
