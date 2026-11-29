// PATCH /api/resources/:id — обновление ресурса (частично). 404, если нет.
import { z } from 'zod'

const bodySchema = z.object({
  name: z.string().trim().min(2, 'Название — минимум 2 символа').max(100, 'Название слишком длинное').optional(),
  type: z.string().trim().max(30).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  responsible: z.string().trim().max(100).nullable().optional(),
})

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Невалидный id ресурса' })
  }

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Невалидное тело запроса',
      data: { issues: parsed.error.issues },
    })
  }

  const db = await getDb()
  const existing = await findResource(db, id)
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Ресурс не найден' })
  }

  const patch = parsed.data
  const { rows } = await db.query<{ id: number; name: string; type: string; description: string | null; responsible: string | null }>(
    `UPDATE resources
     SET name = COALESCE($2, name),
         type = COALESCE($3, type),
         description = COALESCE($4, description),
         responsible = COALESCE($5, responsible)
     WHERE id = $1
     RETURNING id, name, type, description, responsible`,
    [id, patch.name ?? null, patch.type ?? null, patch.description ?? null, patch.responsible ?? null],
  )
  const updated = rows[0]
  if (!updated) throw new Error('UPDATE resources не вернул строку')
  return updated
})
