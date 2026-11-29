<script setup lang="ts">
// Форма создания брони: ресурс, дата, начало/конец, тема, участники.
// Клиентская валидация дублирует серверную (конец > начало, не в прошлом,
// формат email) — сервер всё равно источник истины и отвечает 400/409.
// 409 показываем списком мешающих броней с их интервалами.
import type { ApiBooking, ApiResource } from '~~/shared/booking'
import { parseParticipants } from '~~/shared/booking'
import type { BookingDraft, CreateBookingOutcome, SlotSelection } from '~/composables/useBookings'

const props = defineProps<{
  resources: ApiResource[]
  /** Создание брони — функция из useBookings (тестируемый fetcher внутри) */
  create: (draft: BookingDraft) => Promise<CreateBookingOutcome>
  /** Предзаполнение из календаря (клик по свободному слоту) */
  initial?: SlotSelection | null
}>()

const emit = defineEmits<{
  created: [booking: ApiBooking]
}>()

const resourceId = ref<number | null>(null)
const date = ref('')
const startTime = ref('10:00')
const endTime = ref('11:00')
const title = ref('')
const participants = ref('')
const errors = ref<string[]>([])
const conflicts = ref<ApiBooking[]>([])
const submitting = ref(false)

const timeFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/** Клик по слоту календаря → предзаполняем дату и время */
watch(
  () => props.initial,
  (selection) => {
    if (!selection) return
    resourceId.value = selection.resourceId
    const start = new Date(selection.startAt)
    const end = new Date(selection.endAt)
    date.value = toDateInputValue(start)
    startTime.value = toTimeInputValue(start)
    endTime.value = toTimeInputValue(end)
    errors.value = []
  },
  { immediate: true },
)

function toDateInputValue(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function toTimeInputValue(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function localIso(datePart: string, timePart: string): Date | null {
  if (!datePart || !timePart) return null
  const d = new Date(`${datePart}T${timePart}:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

function validate(start: Date, end: Date): string[] {
  const list: string[] = []
  if (resourceId.value === null) list.push('Выберите ресурс')
  if (title.value.trim().length < 3) list.push('Тема — минимум 3 символа')
  if (end.getTime() <= start.getTime()) list.push('Время окончания должно быть позже времени начала')
  if (start.getTime() <= Date.now()) list.push('Нельзя бронировать прошедшее время')
  const parsed = parseParticipants(participants.value)
  if (parsed.invalid.length > 0) list.push(`Невалидные email: ${parsed.invalid.join(', ')}`)
  return list
}

function conflictLabel(booking: ApiBooking): string {
  return `«${booking.title}» — ${timeFmt.format(new Date(booking.start_at))}–${timeFmt.format(new Date(booking.end_at))}`
}

async function onSubmit() {
  if (submitting.value) return
  conflicts.value = []
  errors.value = []

  const start = localIso(date.value, startTime.value)
  const end = localIso(date.value, endTime.value)
  if (!start || !end) {
    errors.value = ['Укажите дату и время начала и окончания']
    return
  }

  errors.value = validate(start, end)
  if (errors.value.length > 0) return
  const rid = resourceId.value
  if (rid === null) return // уже поймано в validate

  submitting.value = true
  try {
    const outcome = await props.create({
      resource_id: rid,
      title: title.value.trim(),
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      participants: participants.value,
    })
    if (!outcome.ok) {
      if (outcome.conflicts.length > 0) {
        conflicts.value = outcome.conflicts
        errors.value = ['Время пересекается с существующими бронями:']
      } else {
        errors.value = [outcome.message]
      }
      return
    }
    // Успех: очищаем тему/участников, ресурс и дату оставляем для серии броней
    title.value = ''
    participants.value = ''
    emit('created', outcome.booking)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form class="booking-form" data-testid="booking-form" novalidate @submit.prevent="onSubmit">
    <div class="field">
      <label for="bk-resource">Ресурс</label>
      <ResourceSelect id="bk-resource" v-model="resourceId" :resources="resources" />
    </div>

    <div class="field-row">
      <div class="field">
        <label for="bk-date">Дата</label>
        <input id="bk-date" v-model="date" type="date" data-testid="booking-date" required />
      </div>
      <div class="field">
        <label for="bk-start">Начало</label>
        <input id="bk-start" v-model="startTime" type="time" data-testid="booking-start" required />
      </div>
      <div class="field">
        <label for="bk-end">Конец</label>
        <input id="bk-end" v-model="endTime" type="time" data-testid="booking-end" required />
      </div>
    </div>

    <div class="field">
      <label for="bk-title">Тема</label>
      <input
        id="bk-title"
        v-model="title"
        type="text"
        maxlength="200"
        placeholder="Например: Планёрка команды"
        data-testid="booking-title"
        required
      />
    </div>

    <div class="field">
      <label for="bk-participants">Участники (email через запятую)</label>
      <textarea
        id="bk-participants"
        v-model="participants"
        rows="2"
        placeholder="i.lebedev@octagon.local, o.sokolova@octagon.local"
        data-testid="booking-participants"
      />
    </div>

    <ul v-if="errors.length" class="form-errors" data-testid="booking-errors" role="alert">
      <li v-for="(error, i) in errors" :key="i">{{ error }}</li>
      <li v-for="conflict in conflicts" :key="`c${conflict.id}`" class="form-conflict">
        {{ conflictLabel(conflict) }}
      </li>
    </ul>

    <button type="submit" class="btn btn-primary" :disabled="submitting" data-testid="booking-submit">
      {{ submitting ? 'Создаём…' : 'Забронировать' }}
    </button>
  </form>
</template>

<style scoped>
.booking-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field-row {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr;
  gap: 10px;
}

.form-errors {
  margin: 0;
  padding: 10px 14px 10px 30px;
  border-radius: var(--radius-s);
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 13px;
}

.form-conflict {
  font-weight: 600;
}
</style>
