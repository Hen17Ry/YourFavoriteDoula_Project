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
    @click="toggle"
  >
    <span
      class="icon icon-moon"
      aria-hidden="true"
    />{{ t('program.night') }}
  </button>
</template>

<style scoped>
.switch { display: inline-flex; align-items: center; gap: .5rem; padding: 0 .875rem; font: inherit; font-weight: 600; color: inherit; background: none; border: 2px solid currentColor; border-radius: 2px; cursor: pointer; }
.switch[aria-pressed='true'] { background: var(--action); border-color: var(--action); color: var(--craie); }
</style>
