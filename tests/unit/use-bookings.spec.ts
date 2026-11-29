// useBookings: загрузка списка и создание брони с обработкой конфликта 409.
// Fetcher — мок (по образцу useRequestMutations), глобалы ref/ computed —
// из tests/setup.ts.
import { describe, expect, it } from 'vitest'
import type { ApiBooking } from '../../shared/booking'
import { useBookings, type Fetcher } from '../../app/composables/useBookings'

function booking(id: number, startAt: string, title = `Бронь ${id}`): ApiBooking {
  return {
    id,
    resource_id: 1,
    resource_name: 'Переговорная',
    title,
    start_at: startAt,
    end_at: '2026-12-01T11:00:00.000Z',
    participants: [],
    created_by: 1,
    created_at: '2026-11-29T00:00:00.000Z',
  }
}

describe('useBookings', () => {
  it('load: забирает items и сортирует по start_at', async () => {
    const fetcher: Fetcher = async () => ({
      items: [booking(2, '2026-12-01T14:00:00.000Z'), booking(1, '2026-12-01T10:00:00.000Z')],
    })
    const api = useBookings(fetcher)
    await api.load({ resourceId: 1, from: '2026-12-01', to: '2026-12-08' })
    expect(api.bookings.value.map((b) => b.id)).toEqual([1, 2])
    expect(api.loadError.value).toBeNull()
  })

  it('load: ошибка сети → loadError, список пустой', async () => {
    const fetcher: Fetcher = async () => {
      throw new Error('network down')
    }
    const api = useBookings(fetcher)
    await api.load({})
    expect(api.bookings.value).toEqual([])
    expect(api.loadError.value).toContain('Не удалось загрузить брони')
  })

  it('create: успех — бронь добавляется в список', async () => {
    const fetcher: Fetcher = async () => booking(3, '2026-12-01T09:00:00.000Z', 'Новая')
    const api = useBookings(fetcher)
    const outcome = await api.create({
      resource_id: 1,
      title: 'Новая',
      start_at: '2026-12-01T09:00:00.000Z',
      end_at: '2026-12-01T10:00:00.000Z',
      participants: '',
    })
    expect(outcome.ok).toBe(true)
    expect(api.bookings.value.map((b) => b.title)).toEqual(['Новая'])
  })

  it('create: 409 → не выбрасывает наружу, возвращает конфликты для формы', async () => {
    const conflict = booking(9, '2026-12-01T10:00:00.000Z', 'Чужая бронь')
    const fetcher: Fetcher = async () => {
      const err = new Error('Время занято') as Error & {
        statusCode: number
        statusMessage: string
        data: { conflicts: ApiBooking[] }
      }
      err.statusCode = 409
      err.statusMessage = 'Время занято: 1 конфликтующих броней'
      err.data = { conflicts: [conflict] }
      throw err
    }
    const api = useBookings(fetcher)
    const outcome = await api.create({
      resource_id: 1,
      title: 'Пересекающаяся',
      start_at: '2026-12-01T10:30:00.000Z',
      end_at: '2026-12-01T11:30:00.000Z',
      participants: '',
    })
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.conflicts).toHaveLength(1)
    expect(outcome.conflicts[0]?.title).toBe('Чужая бронь')
    expect(api.bookings.value).toEqual([])
  })

  it('create: прочая ошибка → понятное сообщение сервера', async () => {
    const fetcher: Fetcher = async () => {
      const err = new Error('bad request') as Error & { statusCode: number; statusMessage: string }
      err.statusCode = 400
      err.statusMessage = 'Нельзя бронировать прошедшее время'
      throw err
    }
    const api = useBookings(fetcher)
    const outcome = await api.create({
      resource_id: 1,
      title: 'Прошлая',
      start_at: '2020-01-01T09:00:00.000Z',
      end_at: '2020-01-01T10:00:00.000Z',
      participants: '',
    })
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.conflicts).toEqual([])
    expect(outcome.message).toBe('Нельзя бронировать прошедшее время')
  })
})
