<script setup lang="ts">
import type { SaleState } from '#shared/utils/sales'

/** L'état d'une vente, écrit : la couleur seule ne dit rien. */
const { state, attention, received, refunded, total } = defineProps<{ state: SaleState, attention: string | null, received: number, refunded: number, total: number }>()
const { t } = useI18n()
const label = computed(() => attention ? 'todo' : state === 'refunded' && refunded < received ? 'part' : state === 'paid' && received < total ? 'partPaid' : state)
</script>

<template>
  <p
    class="tag"
    :class="attention ? 'todo' : label === 'partPaid' ? 'sent' : state"
  >
    {{ t(`admin.sales.state.${label}`) }}
  </p>
</template>

<style scoped>
.tag { margin-top: .25rem; background: var(--trait); }
.paid { background: var(--sauge); }
.sent { background: var(--brume); }
.late, .todo { background: var(--beurre); border-left: 4px solid var(--action); }
</style>
