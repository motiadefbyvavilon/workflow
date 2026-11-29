<script setup lang="ts">
// Селект ресурса с подписью типа и ответственного.
import type { ApiResource } from '~~/shared/booking'
import { RESOURCE_TYPE_LABELS } from '~~/shared/booking'

defineProps<{
  resources: ApiResource[]
  modelValue: number | null
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
}>()

function onChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  emit('update:modelValue', value === '' ? null : Number(value))
}

function optionLabel(resource: ApiResource): string {
  const type = RESOURCE_TYPE_LABELS[resource.type] ?? resource.type
  return resource.responsible ? `${resource.name} (${type}) — ${resource.responsible}` : `${resource.name} (${type})`
}
</script>

<template>
  <select
    data-testid="resource-select"
    :value="modelValue ?? ''"
    :disabled="disabled"
    @change="onChange"
  >
    <option value="" disabled>Выберите ресурс</option>
    <option v-for="resource in resources" :key="resource.id" :value="resource.id">
      {{ optionLabel(resource) }}
    </option>
  </select>
</template>
