<script setup lang="ts">
import type { SaleState } from '#shared/utils/sales'

/** L'état d'une vente, écrit : la couleur seule ne dit rien. */
const { state, attention, received, refunded } = defineProps<{ state: SaleState, attention: string | null, received: number, refunded: number }>()
const { t } = useI18n()
const label = computed(() => attention ? 'todo' : state === 'refunded' && refunded < received ? 'part' : state)
</script>

<template>
  <p
    class="tag"
    :class="attention ? 'todo' : state"
  >
    {{ t(`admin.sales.state.${label}`) }}
  </p>
</template>

<style scoped>
.tag { width: fit-content; margin-top: .375rem; padding: 0 .5rem; font-weight: 600; background: var(--rose-peche); }
.paid { background: var(--sauge); }
.sent { background: var(--brume); }
.late, .todo { background: var(--beurre); border-left: 4px solid var(--action); }
</style>
