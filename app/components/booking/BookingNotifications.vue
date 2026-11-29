<script setup lang="ts">
// Блок «Уведомления»: внутренние уведомления текущего пользователя
// (записи о бронях, где он участник). Перезагружается по reloadKey —
// родительская страница инкрементирует его после создания брони.
import type { ApiNotification } from '~~/shared/booking'

const props = defineProps<{
  reloadKey: number
}>()

const items = ref<ApiNotification[]>([])
const loading = ref(false)
const loadError = ref<string | null>(null)

const timeFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const res = await $fetch<{ items: ApiNotification[] }>('/api/notifications')
    items.value = res.items
  } catch {
    loadError.value = 'Не удалось загрузить уведомления'
    items.value = []
  } finally {
    loading.value = false
  }
}

watch(() => props.reloadKey, () => {
  void load()
})

onMounted(() => {
  void load()
})
</script>

<template>
  <section class="notif card" aria-label="Уведомления" data-testid="notifications">
    <header class="notif-head">
      <h2>Уведомления</h2>
      <button type="button" class="btn btn-ghost btn-sm" :disabled="loading" @click="load">
        {{ loading ? '…' : 'Обновить' }}
      </button>
    </header>

    <p v-if="loadError" class="notif-error" role="alert">{{ loadError }}</p>
    <p v-else-if="!loading && items.length === 0" class="notif-empty">
      Пока нет уведомлений — они появятся, когда вас добавят участником брони.
    </p>

    <ul v-else class="notif-list">
      <li v-for="item in items" :key="item.id" class="notif-item" :class="{ unread: !item.read }">
        <p class="notif-text">{{ item.text }}</p>
        <time class="notif-time" :datetime="item.created_at">{{ timeFmt.format(new Date(item.created_at)) }}</time>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.notif {
  padding: 16px 18px;
}

.notif-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.notif-head h2 {
  margin: 0;
  font-size: 15px;
}

.notif-error {
  color: var(--danger);
  font-size: 13px;
}

.notif-empty {
  margin: 0;
  color: var(--text-faint);
  font-size: 13px;
}

.notif-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 320px;
  overflow-y: auto;
}

.notif-item {
  padding: 8px 10px;
  border-radius: var(--radius-s);
  background: var(--surface-2);
}

.notif-item.unread {
  border-left: 3px solid var(--accent);
}

.notif-text {
  margin: 0;
  font-size: 13px;
}

.notif-time {
  display: block;
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--text-faint);
}
</style>
