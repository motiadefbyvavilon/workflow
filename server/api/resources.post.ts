// POST /api/resources — создание ресурса. Zod-валидация → 400 с issues.
import { z } from 'zod'

const bodySchema = z.object({
  name: z.string().trim().min(2, 'Название — минимум 2 символа').max(100, 'Название слишком длинное'),
  type: z.string().trim().max(30).default('other'),
  description: z.string().trim().max(500).optional().nullable(),
  responsible: z.string().trim().max(100).optional().nullable(),
})

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Невалидное тело запроса',
      data: { issues: parsed.error.issues },
    })
  }

  const db = await getDb()
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO resources (name, type, description, responsible) VALUES ($1, $2, $3, $4) RETURNING id',
    [parsed.data.name, parsed.data.type, parsed.data.description ?? null, parsed.data.responsible ?? null],
  )
  const created = rows[0]
  if (!created) throw new Error('INSERT resources не вернул строку')
  return {
    id: created.id,
    name: parsed.data.name,
    type: parsed.data.type,
    description: parsed.data.description ?? null,
    responsible: parsed.data.responsible ?? null,
  }
})
