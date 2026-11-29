<script setup lang="ts">
// /booking — модуль «Бронирование ресурсов» (приватный, под auth middleware).
// Слева: форма брони + уведомления; справа: календарь занятости выбранного
// ресурса на неделю (7 × 12 часовых слотов). Ссылка на ICS-экспорт
// расписания ресурса — синхронизация с внешними календарями.
import type { ApiBooking, ApiResource } from '~~/shared/booking'
import type { SlotSelection } from '~/composables/useBookings'

definePageMeta({ middleware: 'auth' })

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** Понедельник 00:00 локального времени */
function mondayOf(d: Date): Date {
  const result = new Date(d)
  result.setHours(0, 0, 0, 0)
  const day = (result.getDay() + 6) % 7 // пн=0 … вс=6
  result.setDate(result.getDate() - day)
  return result
}

const resources = ref<ApiResource[]>([])
const resourcesError = ref<string | null>(null)
const selectedResourceId = ref<number | null>(null)
const weekStart = ref<Date>(mondayOf(new Date()))
const slotSelection = ref<SlotSelection | null>(null)
const notificationsKey = ref(0)

const notice = ref<{ kind: 'success' | 'error'; text: string } | null>(null)
let noticeTimer: ReturnType<typeof setTimeout> | undefined

function showNotice(kind: 'success' | 'error', text: string) {
  notice.value = { kind, text }
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = null
  }, 5000)
}

const { bookings, loading: bookingsLoading, loadError, load, create } = useBookings()

const selectedResource = computed(() => resources.value.find((r) => r.id === selectedResourceId.value) ?? null)

const weekLabelFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' })
const weekLabel = computed(() => {
  const from = weekStart.value
  const to = new Date(from.getTime() + WEEK_MS - 1)
  return `${weekLabelFmt.format(from)} — ${weekLabelFmt.format(to)}`
})

const calendarIcsUrl = computed(() =>
  selectedResourceId.value !== null ? `/api/resources/${selectedResourceId.value}/calendar.ics` : null,
)

async function loadResources(): Promise<void> {
  try {
    resources.value = await $fetch<ApiResource[]>('/api/resources')
    if (selectedResourceId.value === null && resources.value.length > 0) {
      selectedResourceId.value = resources.value[0]?.id ?? null
    }
  } catch {
    resourcesError.value = 'Не удалось загрузить список ресурсов. Обновите страницу.'
  }
}

async function loadWeekBookings(): Promise<void> {
  if (selectedResourceId.value === null) {
    bookings.value = []
    return
  }
  const from = weekStart.value.toISOString()
  const to = new Date(weekStart.value.getTime() + WEEK_MS).toISOString()
  await load({ resourceId: selectedResourceId.value, from, to })
}

function shiftWeek(direction: -1 | 1) {
  weekStart.value = new Date(weekStart.value.getTime() + direction * WEEK_MS)
}

function onSlotSelect(selection: { startAt: string; endAt: string }) {
  if (selectedResourceId.value === null) return
  slotSelection.value = {
    resourceId: selectedResourceId.value,
    startAt: selection.startAt,
    endAt: selection.endAt,
  }
}

function onBookingCreated(booking: ApiBooking) {
  showNotice('success', `Забронировано: «${booking.title}», ${booking.resource_name ?? 'ресурс'}`)
  notificationsKey.value += 1
}

const bookingDayFmt = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
})
const bookingTimeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })

function weekBookingTime(booking: ApiBooking): string {
  const start = new Date(booking.start_at)
  const end = new Date(booking.end_at)
  return `${bookingDayFmt.format(start)} — ${bookingTimeFmt.format(end)}`
}

watch([selectedResourceId, weekStart], () => {
  void loadWeekBookings()
})

onMounted(() => {
  void loadResources()
})

onBeforeUnmount(() => {
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>

<template>
  <div class="booking-page">
    <header class="page-head">
      <div>
        <h1>Бронирование ресурсов</h1>
        <p class="page-sub">Переговорные, оборудование и транспорт — без двойных броней.</p>
      </div>
      <a
        v-if="calendarIcsUrl"
        :href="calendarIcsUrl"
        class="btn btn-ghost btn-sm ics-link"
        download
        data-testid="ics-export"
      >
        Экспорт ICS
      </a>
    </header>

    <p v-if="notice" class="notice" :class="`notice-${notice.kind}`" role="status" data-testid="booking-notice">
      {{ notice.text }}
      <button type="button" class="notice-close" aria-label="Закрыть уведомление" @click="notice = null">✕</button>
    </p>

    <div class="booking-grid">
      <aside class="booking-side">
        <section class="card side-card">
          <h2>Новая бронь</h2>
          <p v-if="resourcesError" class="side-error" role="alert">{{ resourcesError }}</p>
          <p v-else-if="resources.length === 0" class="side-empty">Список ресурсов пуст.</p>
          <BookingForm
            v-else
            :resources="resources"
            :create="create"
            :initial="slotSelection"
            @created="onBookingCreated"
          />
        </section>

        <BookingNotifications :reload-key="notificationsKey" />
      </aside>

      <section class="card cal-card">
        <header class="cal-head">
          <div class="field cal-resource-field">
            <label for="cal-resource">Ресурс</label>
            <ResourceSelect id="cal-resource" v-model="selectedResourceId" :resources="resources" />
          </div>
          <div class="cal-nav">
            <button type="button" class="btn btn-ghost btn-sm" aria-label="Предыдущая неделя" @click="shiftWeek(-1)">
              ←
            </button>
            <span class="cal-week mono" data-testid="week-label">{{ weekLabel }}</span>
            <button type="button" class="btn btn-ghost btn-sm" aria-label="Следующая неделя" @click="shiftWeek(1)">
              →
            </button>
          </div>
        </header>

        <p v-if="selectedResource" class="cal-resource-info">
          {{ selectedResource.name }}
          <span v-if="selectedResource.description" class="cal-resource-desc">— {{ selectedResource.description }}</span>
        </p>

        <p v-if="loadError" class="cal-error" role="alert">{{ loadError }}</p>
        <p v-else-if="bookingsLoading" class="cal-loading" aria-live="polite">Загружаем занятость…</p>

        <BookingCalendar
          v-if="selectedResourceId !== null"
          :bookings="bookings"
          :week-start="weekStart"
          @select="onSlotSelect"
        />
        <p class="cal-hint">Клик по свободному слоту подставит дату и время в форму.</p>

        <section v-if="bookings.length > 0" class="week-bookings" aria-label="Брони недели">
          <h3>Брони недели</h3>
          <ul class="week-bookings-list">
            <li v-for="booking in bookings" :key="booking.id" class="week-booking">
              <span class="week-booking-time mono">
                {{ weekBookingTime(booking) }}
              </span>
              <span class="week-booking-title">{{ booking.title }}</span>
              <a
                class="week-booking-ics mono"
                :href="`/api/bookings/${booking.id}/calendar.ics`"
                download
                :aria-label="`ICS-файл брони ${booking.title}`"
              >
                .ics
              </a>
            </li>
          </ul>
        </section>
      </section>
    </div>
  </div>
</template>

<style scoped>
.booking-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.page-head h1 {
  margin: 0 0 4px;
  font-size: 22px;
  letter-spacing: -0.01em;
}

.page-sub {
  margin: 0;
  color: var(--text-secondary);
  font-size: 14px;
}

.notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 0;
  padding: 10px 14px;
  border-radius: var(--radius-m);
  font-size: 13.5px;
  font-weight: 600;
}

.notice-success {
  background: var(--p-green-100);
  color: var(--p-green-600);
}

.notice-error {
  background: var(--danger-soft);
  color: var(--danger);
}

.notice-close {
  border: 0;
  background: transparent;
  font-weight: 700;
  color: inherit;
}

.booking-grid {
  display: grid;
  grid-template-columns: minmax(300px, 380px) 1fr;
  gap: 16px;
  align-items: start;
}

.booking-side {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.side-card {
  padding: 16px 18px;
}

.side-card h2 {
  margin: 0 0 12px;
  font-size: 15px;
}

.side-error,
.side-empty {
  margin: 0;
  font-size: 13px;
  color: var(--text-faint);
}

.side-error {
  color: var(--danger);
}

.cal-card {
  padding: 16px 18px;
}

.cal-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.cal-resource-field {
  min-width: 240px;
  flex: 1;
}

.cal-nav {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cal-week {
  font-size: 13px;
  color: var(--text-secondary);
  white-space: nowrap;
}

.cal-resource-info {
  margin: 0 0 10px;
  font-size: 13.5px;
  font-weight: 600;
}

.cal-resource-desc {
  font-weight: 400;
  color: var(--text-secondary);
}

.cal-error {
  color: var(--danger);
  font-size: 13px;
}

.cal-loading {
  color: var(--text-faint);
  font-size: 13px;
}

.cal-hint {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--text-faint);
}

.week-bookings {
  margin-top: 14px;
  border-top: 1px solid var(--border);
  padding-top: 12px;
}

.week-bookings h3 {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--text-secondary);
}

.week-bookings-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.week-booking {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 13px;
}

.week-booking-time {
  color: var(--text-faint);
  font-size: 12px;
  white-space: nowrap;
}

.week-booking-title {
  flex: 1;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.week-booking-ics {
  font-size: 12px;
  color: var(--accent);
  text-decoration: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-s);
  padding: 1px 7px;
}

.week-booking-ics:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

@media (max-width: 900px) {
  .booking-grid {
    grid-template-columns: 1fr;
  }
}
</style>