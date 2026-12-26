<script setup lang="ts">
import text from '~~/i18n/pages/semaine.fr.json'

/** Sur iPhone, l'ajout à l'écran d'accueil n'est proposé par personne : expliqué une seule fois, puis plus jamais. */
const isShown = ref(false)
const KEY = 'accueil-explique'
onMounted(() => {
  try {
    if (!isApple() || isInstalled() || localStorage.getItem(KEY)) return
    localStorage.setItem(KEY, '1')
    isShown.value = true
  }
  catch {
    // Stockage refusé : elle reviendrait à chaque visite, donc jamais
  }
})
</script>

<template>
  <p
    v-if="isShown"
    class="hint"
  >
    {{ text.hint }} <button
      class="lien"
      type="button"
      @click="isShown = false"
    >
      {{ text.hintClose }}
    </button>
  </p>
</template>

<style scoped>
.hint { margin: .5rem 0; padding: .75rem 1rem; background: var(--brume); }
button { padding: 0; font: inherit; color: inherit; background: none; border: 0; }
</style>
