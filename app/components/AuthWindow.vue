<script setup lang="ts">
/** `wide` : deux colonnes sur un grand écran, pour une page à lire. */
const { wide = false, plain = false } = defineProps<{ wide?: boolean, /** Ouverte depuis un e-mail, peut-être après une perte : ni rose, ni logo, qui montre une mère et ses enfants. */ plain?: boolean }>()
const { t } = useI18n()
</script>

<!-- Une fenêtre éclairée dans une façade rose : le formulaire est la seule lumière de la page. -->
<template>
  <div
    class="page"
    :class="{ calm: plain }"
  >
    <main>
      <div
        class="opening"
        :class="{ wide }"
      >
        <span
          class="shutter"
          aria-hidden="true"
        />
        <div class="window">
          <img
            v-if="!plain"
            class="logo"
            src="/logo/coeur-prune.svg"
            width="710"
            height="672"
            :alt="t('home.title')"
          >
          <slot />
        </div>
        <span
          class="shutter"
          aria-hidden="true"
        />
      </div>
      <div
        v-if="$slots.after"
        class="after"
      >
        <slot name="after" />
      </div>
      <a
        class="lien alert"
        :href="plain ? '/numeros' : '/signes-alerte'"
      ><span
        v-if="!plain"
        class="icon icon-alert"
        aria-hidden="true"
      />{{ t(plain ? 'space.numbers' : 'site.alert') }}</a>
    </main>
  </div>
</template>

<style scoped>
.calm { --rose: #a99cd0; --rose-clair: #d9cff0; --aube: #f4f1fa; }
.page { display: flex; min-height: 100dvh; flex-direction: column; background: var(--rose-clair); }
main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 1.25rem 0 2.5rem; }
.opening { display: flex; width: 100%; max-width: 58rem; justify-content: center; border-bottom: 14px solid var(--craie); }
.window { flex: 0 1 28rem; min-width: 0; background: linear-gradient(var(--aube), var(--craie) 55%); border: 12px solid var(--craie); border-bottom: 0; padding: 1.75rem 1.25rem 2rem; }
.wide { max-width: 78rem; }
.wide .window { flex-basis: 66rem; }
.logo { display: block; width: auto; height: 4.5rem; margin-bottom: 1.25rem; }
.shutter { flex: 1 1 .75rem; max-width: 12rem; background: var(--rose); }
.alert { gap: .5rem; margin-top: 1rem; }
.after { padding: 1rem 1.5rem 0; }
.window :slotted(h1) { font-size: 2.25rem; outline: none; }
.window :slotted(h1 + p) { margin-top: .75rem; }
@media (min-width: 48rem) {
  main { padding: 2rem 0 3rem; }
  .shutter { border: 10px solid var(--rose); background: repeating-linear-gradient(var(--rose) 0 13px, var(--rose-clair) 13px 15px); }
  .window { padding: 3rem 2.5rem 2.5rem; }
  .logo { height: 6rem; }
  .window :slotted(h1) { font-size: 2.5rem; }
}
</style>
