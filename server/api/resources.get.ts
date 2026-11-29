// GET /api/resources — список ресурсов для бронирования. Любой
// авторизованный пользователь (страница /booking под auth middleware).
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const db = await getDb()
  const { rows } = await db.query(
    'SELECT id, name, type, description, responsible FROM resources ORDER BY name ASC',
  )
  return rows
})
