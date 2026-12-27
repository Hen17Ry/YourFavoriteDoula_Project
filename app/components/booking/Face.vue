<script setup lang="ts">
/** Une doula au moment de réserver : son visage, son prénom, ses langues. Sans profil publié, son prénom seul. */
defineProps<{ name: string, profile?: { portrait: { file: string, alt: string, width: number, height: number }, languages: string[] } }>()
</script>

<template>
  <span class="face">
    <img
      v-if="profile"
      :src="getImage(profile.portrait.file, 480)"
      :width="profile.portrait.width"
      :height="profile.portrait.height"
      alt=""
      decoding="async"
    >
    <span><strong>{{ name }}</strong><DoulaLanguages
      v-if="profile"
      :list="profile.languages"
    /></span>
  </span>
</template>

<style scoped>
.face { display: flex; align-items: center; gap: 1rem; min-height: 2.75rem; }
img { flex: none; width: 4.5rem; height: 5.25rem; object-fit: cover; object-position: 50% 25%; border-bottom: 5px solid var(--rose); border-radius: 50% 50% 0 0 / 1rem 1rem 0 0; }
span > span { display: grid; }
</style>
