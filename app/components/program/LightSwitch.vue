<script setup lang="ts">
/** Un interrupteur : la chambre s'assombrit. Sans JavaScript, l'écran suit déjà le réglage du téléphone. */
const { t } = useI18n()
const { light, setLight } = useLight()
const isDark = ref(light.value === 'night')
onMounted(() => {
  isDark.value = light.value ? light.value === 'night' : matchMedia('(prefers-color-scheme: dark)').matches
})
function toggle() {
  isDark.value = !isDark.value
  setLight(isDark.value ? 'night' : 'day')
}
</script>

<template>
  <button
    class="switch"
    type="button"
    :aria-pressed="isDark"
    :title="t('program.night')"
    @click="toggle"
  >
    <span
      class="icon icon-moon"
      aria-hidden="true"
    /><span class="long">{{ t('program.night') }}</span>
  </button>
</template>

<style scoped>
.switch { display: flex; align-items: center; gap: .875rem; width: 100%; min-height: 3rem; padding: 0 .625rem; border: 0; border-radius: 12px; font: inherit; font-weight: 500; color: var(--gris); background: none; cursor: pointer; }
.switch:hover { background: var(--survol); }
.switch[aria-pressed='true'] { color: var(--encre); font-weight: 600; }
@media (min-width: 48rem) { .switch { width: 3.25rem; min-height: 2.75rem; padding: 0; justify-content: center; } .long { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
@media (min-width: 67.5rem) { .switch { width: 100%; padding: 0 .75rem; gap: .75rem; justify-content: flex-start; } .long { position: static; width: auto; height: auto; clip-path: none; } .icon { width: 1.375rem; height: 1.375rem; } }
</style>
