<script setup lang="ts">
// Календарь занятости ресурса: сетка 7 дней × часовые слоты (08:00–20:00).
// Занятый слот — любая бронь, пересекающаяся с полуинтервалом слота
// [start, end) (проверка — shared overlaps: стык границ не конфликтует).
// Клик по свободному слоту эмитит select — форма предзаполняется датой/временем.
// Локаль форматирования — Intl ru-RU (без сторонних библиотек).
import type { ApiBooking } from '~~/shared/booking'
import { overlaps } from '~~/shared/booking'

const props = defineProps<{
  bookings: ApiBooking[]
  /** Понедельник отображаемой недели */
  weekStart: Date
}>()

const emit = defineEmits<{
  select: [selection: { startAt: string; endAt: string }]
}>()

const DAY_START_HOUR = 8
const DAY_END_HOUR = 20
const HOURS = Array.from({ length: DAY_END_HOUR - DAY_START_HOUR }, (_, i) => DAY_START_HOUR + i)
const HOUR_MS = 60 * 60 * 1000

const dayHeaderFmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })

const today = new Date()
today.setHours(0, 0, 0, 0)

interface CalCell {
  day: Date
  hour: number
  dayKey: string // yyyy-mm-dd
  timeLabel: string
  past: boolean
  today: boolean
  booking: ApiBooking | null
}

/** Ячейки сетки: для каждого часа — 7 дней (пн–вс) */
const rows = computed<CalCell[][]>(() => {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(props.weekStart)
    d.setDate(d.getDate() + i)
    d.setHours(0, 0, 0, 0)
    return d
  })
  return HOURS.map((hour) =>
    days.map((day) => {
      const slotStart = new Date(day)
      slotStart.setHours(hour, 0, 0, 0)
      const slotEnd = new Date(slotStart.getTime() + HOUR_MS)
      const booking =
        props.bookings.find((b) => overlaps(b.start_at, b.end_at, slotStart.toISOString(), slotEnd.toISOString())) ??
        null
      return {
        day,
        hour,
        dayKey: `${slotStart.getFullYear()}-${String(slotStart.getMonth() + 1).padStart(2, '0')}-${String(slotStart.getDate()).padStart(2, '0')}`,
        timeLabel: timeLabel(hour),
        past: slotStart.getTime() <= Date.now(),
        today: day.getTime() === today.getTime(),
        booking,
      }
    }),
  )
})

const dayHeaders = computed(() => (rows.value[0] ?? []).map((cell) => ({ key: cell.dayKey, label: dayHeaderFmt.format(cell.day), today: cell.today })))

function timeLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

function bookingTooltip(booking: ApiBooking): string {
  return `${booking.title}: ${timeFmt.format(new Date(booking.start_at))}–${timeFmt.format(new Date(booking.end_at))}`
}

function onSlotClick(cell: CalCell) {
  const start = new Date(cell.day)
  start.setHours(cell.hour, 0, 0, 0)
  const end = new Date(start.getTime() + HOUR_MS)
  emit('select', { startAt: start.toISOString(), endAt: end.toISOString() })
}
</script>

<template>
  <div class="cal" role="grid" aria-label="Календарь занятости ресурса">
    <div class="cal-corner" />
    <div
      v-for="head in dayHeaders"
      :key="head.key"
      class="cal-day-head"
      :class="{ today: head.today }"
      role="columnheader"
    >
      {{ head.label }}
    </div>

    <template v-for="(cells, rowIndex) in rows" :key="rowIndex">
      <div class="cal-hour mono" role="rowheader">{{ timeLabel(HOURS[rowIndex] ?? 0) }}</div>
      <button
        v-for="cell in cells"
        :key="`${cell.dayKey}-${cell.timeLabel}`"
        type="button"
        role="gridcell"
        class="cal-slot"
        :class="{ busy: cell.booking, past: cell.past }"
        :disabled="cell.past"
        :aria-label="`${cell.dayKey}, ${cell.timeLabel}`"
        :data-testid="`slot-${cell.dayKey}-${cell.timeLabel}`"
        @click="onSlotClick(cell)"
      >
        <span v-if="cell.booking" class="cal-booking" :title="bookingTooltip(cell.booking)">
          {{ cell.booking.title }}
        </span>
      </button>
    </template>
  </div>
</template>

<style scoped>
.cal {
  display: grid;
  grid-template-columns: 46px repeat(7, minmax(0, 1fr));
  gap: 2px;
  overflow-x: auto;
}

.cal-corner {
  position: sticky;
  left: 0;
}

.cal-day-head {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-secondary);
  text-transform: capitalize;
  text-align: center;
  padding: 6px 2px;
}

.cal-day-head.today {
  color: var(--accent);
}

.cal-hour {
  font-size: 11px;
  color: var(--text-faint);
  text-align: right;
  padding: 4px 6px 0 0;
  line-height: 1.1;
}

.cal-slot {
  min-height: 34px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  padding: 2px 4px;
  font-size: 11px;
  text-align: left;
  overflow: hidden;
}

.cal-slot:hover:not(:disabled):not(.busy) {
  background: var(--accent-soft);
  border-color: var(--accent);
  cursor: pointer;
}

.cal-slot:disabled {
  background: var(--surface-2);
  cursor: not-allowed;
}

.cal-slot.busy {
  background: var(--accent-soft);
  border-color: var(--accent);
  cursor: default;
}

.cal-slot.past.busy {
  opacity: 0.55;
}

.cal-booking {
  display: block;
  font-weight: 600;
  color: var(--accent-strong);
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
</style>
