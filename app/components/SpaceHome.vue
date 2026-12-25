<script setup lang="ts">
/** Accueil encore vide, le même pour la mère et la doula. */
defineProps<{ title: string, text: string }>()
const { t } = useI18n()
</script>

<template>
  <div class="page">
    <header>
      <img
        src="/logo/navbar.svg"
        width="2655"
        height="672"
        :alt="t('home.title')"
      >
    </header>
    <main>
      <div class="sill">
        <div>
          <h1>{{ title }}</h1>
          <p>{{ text }}</p>
        </div>
      </div>
      <p class="links">
        <LogoutButton :label="t('auth.logout')" />
        <LogoutButton
          :label="t('auth.logoutAll')"
          everywhere
        />
      </p>
    </main>
  </div>
</template>

<style scoped>
.page { max-width: 52rem; margin: 0 auto; padding: 1.75rem 1.25rem 3rem; }
img { display: block; width: auto; height: 2.5rem; margin-bottom: 1.5rem; }
/* Une fenêtre éclairée, posée sur son appui */
.sill { padding: 12px 12px 0; background: var(--rose-clair); border-bottom: 12px solid var(--rose); }
.sill > div { padding: 2rem 1.25rem 2.25rem; background: linear-gradient(var(--aube), var(--craie) 60%); }
h1 { font-size: 2rem; }
h1 + p { margin-top: .75rem; }
.links { display: flex; flex-direction: column; align-items: start; margin-top: 1.5rem; }
@media (min-width: 48rem) {
  .page { padding: 3rem 2rem; }
  .sill > div { padding: 3.5rem 3rem; }
  h1 { font-size: 2.75rem; }
  .links { flex-direction: row; gap: 2rem; }
}
</style>
