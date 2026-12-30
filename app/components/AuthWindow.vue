<script setup lang="ts">
/** Connexion, et pages ouvertes depuis un e-mail. `wide` : une page à lire, sans illustration. */
const { wide = false, plain = false, numbers = false } = defineProps<{ /** En bas, les numéros d'urgence au lieu des signes d'alerte, qui parlent de grossesse. */ numbers?: boolean, wide?: boolean, /** Peut être lue après une perte : ni rose, ni logo, qui montre une mère et ses enfants. */ plain?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <div
    class="espace entry"
    :class="{ calm: plain, split: !wide && !plain }"
  >
    <main>
      <a
        class="logo"
        href="/"
      ><strong v-if="plain">{{ t('home.title') }}</strong>
        <img
          v-else
          src="/logo/navbar.svg"
          width="2656"
          height="547"
          :alt="t('home.title')"
        ></a>
      <div class="form">
        <slot />
        <div
          v-if="$slots.after"
          class="after"
        >
          <slot name="after" />
        </div>
      </div>
      <a
        class="lien alert"
        :href="numbers ? '/numeros' : '/signes-alerte'"
      >{{ t(numbers ? 'space.numbers' : 'space.urgent') }}</a>
    </main>
    <img
      v-if="!wide && !plain"
      class="art"
      src="/espaces/fenetre.svg"
      width="700"
      height="860"
      alt=""
    >
  </div>
</template>

<style scoped>
.entry { display: grid; }
main { display: flex; flex-direction: column; width: 100%; max-width: 72rem; margin-inline: auto; padding: 1.5rem 1.25rem 1.5rem; }
.logo { display: inline-flex; align-items: center; align-self: flex-start; min-height: 2.75rem; color: inherit; text-decoration: none; }
.logo img { display: block; width: auto; height: 2.125rem; }
.logo strong { font-size: 1.125rem; font-weight: 600; }
.form { width: 100%; padding-block: 1.25rem 2rem; }
.calm main { max-width: 38rem; }
.after { margin-top: 1.25rem; }
.alert { align-self: flex-start; font-size: .9375rem; font-weight: 500; }
.form :slotted(h1) { outline: none; }
.form :slotted(h1 + p) { margin-top: .5rem; color: var(--gris); }
.form :slotted(form) { margin-top: 1.25rem; }
.art { display: block; width: 100%; height: 11.5rem; object-fit: cover; object-position: 50% 42%; }
@media (max-width: 47.99rem) { .split { grid-template-rows: auto 1fr; } .split .art { order: -1; } }
@media (min-width: 48rem) {
  main { padding: 2.5rem var(--marge); }
  .split { grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); background: linear-gradient(90deg, var(--fond) 48.8%, var(--rose) 0); }
  .calm main { padding-inline: 2rem; }
  .calm .form { margin-block: auto; }
  .split main { max-width: none; margin: 0; padding-inline: clamp(2rem, 7vw, 6.5rem); }
  .split .form { max-width: 25rem; margin-block: auto; }
  .art { position: sticky; top: 0; height: 100dvh; object-position: 50% 50%; }
}
@media (min-width: 48rem) and (max-width: 63.99rem) { .split main { padding-inline: 1.75rem; } }
</style>
