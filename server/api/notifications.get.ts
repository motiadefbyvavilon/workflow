// GET /api/notifications — внутренние уведомления участникам броней.
// По умолчанию пользователь видит уведомления на свой email; ?all=1 —
// полный журнал (для admin/operator). Последние 50, новые сверху.
import { z } from 'zod'

const querySchema = z.object({
  all: z.coerce.boolean().default(false),
  email: z.string().trim().max(200).optional(),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const parsed = querySchema.safeParse(getQuery(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Невалидные параметры запроса',
      data: { issues: parsed.error.issues },
    })
  }

  const db = await getDb()
  const isStaff = user.role === 'admin' || user.role === 'operator'
  const email = parsed.data.email ?? (parsed.data.all && isStaff ? undefined : user.email)

  const where = email ? 'WHERE email = $1' : ''
  const params = email ? [email] : []
  const { rows } = await db.query<{ id: number; email: string; text: string; created_at: string | Date; read: boolean }>(
    `SELECT id, email, text, created_at, read FROM notifications ${where} ORDER BY created_at DESC LIMIT 50`,
    params,
  )
  return {
    items: rows.map((r) => ({
      ...r,
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : new Date(r.created_at).toISOString(),
    })),
  }
})
