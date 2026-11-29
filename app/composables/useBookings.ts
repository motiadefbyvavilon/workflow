// Данные бронирования: список броней за период + создание с обработкой 409.
// Функция запроса — параметр (по образцу useRequestMutations): тесты
// подставляют мок, в приложении дефолт — $fetch.
import type { ApiBooking } from '~~/shared/booking'

export interface BookingDraft {
  resource_id: number
  title: string
  start_at: string // ISO
  end_at: string // ISO
  participants: string // сырой список email через запятую
}

export type CreateBookingOutcome =
  | { ok: true; booking: ApiBooking }
  | { ok: false; conflicts: ApiBooking[]; message: string }

/** Выбор свободного слота в календаре → предзаполнение формы */
export interface SlotSelection {
  resourceId: number
  startAt: string // ISO
  endAt: string // ISO
}

export type Fetcher = <T>(
  url: string,
  options?: { method?: string; body?: unknown; query?: Record<string, string> },
) => Promise<T>

function byStart(a: ApiBooking, b: ApiBooking): number {
  return a.start_at.localeCompare(b.start_at)
}

export function useBookings(fetcher: Fetcher = $fetch as unknown as Fetcher) {
  const bookings = ref<ApiBooking[]>([])
  const loading = ref(false)
  const loadError = ref<string | null>(null)

  /** Загрузка броней с фильтром (календарь занятости ресурса за неделю) */
  async function load(params: { resourceId?: number; from?: string; to?: string }): Promise<void> {
    loading.value = true
    loadError.value = null
    try {
      const query: Record<string, string> = {}
      if (params.resourceId !== undefined) query.resource_id = String(params.resourceId)
      if (params.from) query.from = params.from
      if (params.to) query.to = params.to
      const res = await fetcher<{ items: ApiBooking[] }>('/api/bookings', { query })
      bookings.value = [...res.items].sort(byStart)
    } catch {
      loadError.value = 'Не удалось загрузить брони. Проверьте соединение и обновите страницу.'
      bookings.value = []
    } finally {
      loading.value = false
    }
  }

  /** Создание брони. 409 не выбрасывает наружу — возвращается ветка
   *  с конфликтами, форма показывает их списком. */
  async function create(draft: BookingDraft): Promise<CreateBookingOutcome> {
    try {
      const booking = await fetcher<ApiBooking>('/api/bookings', { method: 'POST', body: draft })
      bookings.value = [...bookings.value, booking].sort(byStart)
      return { ok: true, booking }
    } catch (err) {
      const e = err as { statusCode?: number; statusMessage?: string; data?: { conflicts?: ApiBooking[] } }
      if (e?.statusCode === 409) {
        return {
          ok: false,
          conflicts: e.data?.conflicts ?? [],
          message: e.statusMessage ?? 'Время уже занято другой бронью',
        }
      }
      return { ok: false, conflicts: [], message: e?.statusMessage ?? 'Не удалось создать бронь' }
    }
  }

  return { bookings, loading, loadError, load, create }
}
