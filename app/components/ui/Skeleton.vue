<script setup lang="ts">
/** Pendant une lecture : la forme de ce qui arrive. Le lecteur d'écran entend « Chargement ». */
const { lines = 3 } = defineProps<{ lines?: number }>()
const { t } = useI18n()
</script>

<template>
  <div role="status">
    <span class="cache">{{ t('ui.loading') }}</span>
    <div
      v-for="n in lines"
      :key="n"
      class="row"
      aria-hidden="true"
    >
      <span class="pic" />
      <span class="body"><i /><i /></span>
    </div>
  </div>
</template>

<style scoped>
.pic { background: var(--trait); }
i { display: block; width: 55%; height: .75rem; border-radius: 6px; background: var(--trait); }
i + i { width: 35%; margin-top: .5rem; }
</style>
