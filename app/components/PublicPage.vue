<script setup lang="ts">
/** Page publique simple : la navbar, un titre dans le ciel rose, le texte, le trottoir du pied de page. */
defineProps<{ title: string, lead: string }>()
const { t } = useI18n()
const heading = useTemplateRef('heading')
/** Quand la page change d'état : le titre est lu, et visible. */
defineExpose({
  focusTitle: () => {
    window.scrollTo(0, 0)
    heading.value?.focus()
  },
})
</script>

<template>
  <div class="public">
    <a
      class="skip"
      href="#contenu"
    >{{ t('landing.header.skip') }}</a>
    <FacadeEntete />
    <main id="contenu">
      <header class="top">
        <h1
          ref="heading"
          tabindex="-1"
        >
          {{ title }}
        </h1>
        <p>{{ lead }}</p>
      </header>
      <slot />
    </main>
    <FacadePied />
  </div>
</template>

<style scoped>
.public { display: flex; flex-direction: column; min-height: 100dvh; }
main { flex: 1; }
.skip { position: fixed; z-index: 20; top: .5rem; left: .5rem; display: inline-flex; align-items: center; padding: .5rem 1rem; background: var(--prune); color: var(--craie); transform: translateY(-200%); }
.skip:focus { transform: none; }
/* Le mur rose de l'immeuble, posé sur sa corniche de pierre */
.top { padding: 7.5rem 1.25rem 2.5rem; background: var(--rose-peche); border-bottom: 10px solid var(--rose-clair); }
.top h1 { outline: none; max-width: 12em; font-size: clamp(2.25rem, 1.4rem + 3.4vw, 4.25rem); }
.top p::first-letter { text-transform: uppercase; }
.top p { margin-top: 1rem; max-width: 26em; font-size: 1.25rem; font-weight: 500; line-height: 1.4; }
@media (min-width: 40rem) { .top { padding-inline: 3rem; } }
@media (min-width: 64rem) { .top { padding: 9.5rem 3.5rem 3.5rem; } }
</style>
