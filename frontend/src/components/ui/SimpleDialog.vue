<script setup lang="ts">
import ButtonPrimary from '@/components/ui/ButtonPrimary.vue'
import ButtonSecondary from '@/components/ui/ButtonSecondary.vue'

type DialogButton = {
  action: string
  text: string
  type?: 'primary' | 'secondary'
}

// --- Component Interface -----------------------------------------------------

withDefaults(
  defineProps<{
    buttons?: DialogButton[]
    maxWidth?: number
    message: string
    modelValue: boolean
    title: string
  }>(),
  {
    buttons: () => [],
    maxWidth: 500,
  },
)

const emit = defineEmits<{
  'button-click': [action: string]
  'update:modelValue': [value: boolean]
}>()

// --- Component Methods -------------------------------------------------------

const handleButtonClick = (action: string) => {
  emit('button-click', action)
  emit('update:modelValue', false)
}
</script>

<template>
  <v-dialog
    :max-width="maxWidth ? maxWidth : 500"
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <v-card color="background">
      <v-card-title class="pb-3 pt-6 px-6 text-wrap">
        <h4 class="ma-0">{{ title }}</h4>
      </v-card-title>
      <v-card-text class="px-6 py-3">
        <div>
          <p class="ma-0">{{ message }}</p>
        </div>
        <div>
          <slot />
        </div>
      </v-card-text>
      <v-card-actions class="ga-4 justify-end pb-6 pt-3 px-6">
        <component
          :is="btn.type === 'primary' ? ButtonPrimary : ButtonSecondary"
          v-for="btn in buttons"
          :key="btn.action"
          :text="btn.text"
          @click="handleButtonClick(btn.action)"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
