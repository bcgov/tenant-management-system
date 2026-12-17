<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

// --- Component Interface -----------------------------------------------------

const {
  delayMilliseconds = 300,
  loading,
  loadingMessage = 'Loading...',
} = defineProps<{
  delayMilliseconds?: number
  loading: boolean
  loadingMessage?: string
}>()

// --- Component State ---------------------------------------------------------

const showSpinner = ref(false)
let timeout: ReturnType<typeof globalThis.setTimeout> | null = null

// --- Watchers and Effects ----------------------------------------------------

watch(
  () => loading,
  (isLoading) => {
    if (isLoading) {
      timeout = globalThis.setTimeout(() => {
        showSpinner.value = true
      }, delayMilliseconds)
    } else {
      showSpinner.value = false
      if (timeout) {
        clearTimeout(timeout)
        timeout = null
      }
    }
  },
  { immediate: true },
)

// --- Component Lifecycle -----------------------------------------------------

onBeforeUnmount(() => {
  if (timeout) {
    clearTimeout(timeout)
  }
})
</script>

<template>
  <v-container class="ma-0 pa-0">
    <v-row v-if="loading && showSpinner" class="align-center justify-center">
      <v-col class="text-center" cols="auto">
        <v-progress-circular class="mt-8" indeterminate />
        <div v-if="loadingMessage" class="mt-2">
          {{ loadingMessage }}
        </div>
      </v-col>
    </v-row>
    <template v-else-if="!loading">
      <div>
        <slot />
      </div>
    </template>
  </v-container>
</template>
