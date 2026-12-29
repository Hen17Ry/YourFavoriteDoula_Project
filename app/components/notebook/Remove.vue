<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'

/** Supprimer demande toujours une confirmation, au même endroit. */
const { url, body, method = 'POST' } = defineProps<{ label: string, note: string, confirm: string, url: string, body: Record<string, unknown>, method?: 'POST' | 'DELETE' }>()
const emit = defineEmits<{ removed: [] }>()
const { pending, problem, minutes, send } = useAuthRequest()
const isAsking = ref(false)
const opener = useTemplateRef('opener')
async function close() {
  isAsking.value = false
  await nextTick()
  opener.value?.focus()
}
async function remove() {
  // Déjà supprimé dans un autre onglet : c'est ce qu'elle voulait
  if (await send(url, body, method) || problem.value === 'expired') emit('removed')
}
</script>

<template>
  <div class="remove">
    <button
      v-if="!isAsking"
      ref="opener"
      class="lien"
      type="button"
      @click="isAsking = true"
    >
      {{ label }}
    </button>
    <form
      v-else
      @submit.prevent="remove"
    >
      <p>{{ note }}</p>
      <slot />
      <AccountNotice
        :problem="problem"
        :minutes="minutes"
      />
      <AccountActions
        :label="confirm"
        :pending="pending"
        :back="text.cancel"
        @cancel="close"
      />
    </form>
  </div>
</template>

<style scoped>
form { display: grid; gap: .5rem; }
</style>
