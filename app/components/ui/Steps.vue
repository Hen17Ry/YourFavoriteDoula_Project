<script setup lang="ts">
/** « Pour commencer » : ce qui est fait vraiment, puis le reste. Se masque d'un geste, et disparaît quand tout est fait. */
const { t } = useI18n()
const { data } = await useFetch('/api/guide', { key: 'guide' })
const steps = computed(() => data.value?.steps ?? [])
const done = computed(() => steps.value.filter(step => step.done).length)
const { send } = useAuthRequest()
async function hide() {
  if (await send('/api/guide/hide')) data.value = { steps: null }
}
</script>

<template>
  <section
    v-if="steps.length"
    class="start"
    aria-labelledby="commencer"
  >
    <header>
      <h2 id="commencer">
        {{ t('guide.title') }}
      </h2>
      <span class="s">{{ t('guide.count', { done, total: steps.length }) }}</span>
      <button
        class="lien"
        type="button"
        @click="hide"
      >
        {{ t('guide.hide') }}
      </button>
    </header>
    <ul>
      <li
        v-for="step in steps"
        :key="step.key"
        :class="{ done: step.done }"
      >
        <span
          class="mark"
          aria-hidden="true"
        ><span
          v-if="step.done"
          class="icon icon-check"
        /></span>
        <span v-if="step.done">{{ t(`guide.steps.${step.key}`) }}<span class="cache"> : {{ t('guide.done') }}</span></span>
        <NuxtLink
          v-else
          :to="step.to"
        >{{ t(`guide.steps.${step.key}`) }}</NuxtLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.start { margin-bottom: 1.75rem; padding: 1.25rem 1.375rem 1rem; background: var(--voile); border-radius: 20px; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .75rem; }
h2 { font-size: 1.125rem; }
header .lien { margin-left: auto; font-size: .9375rem; font-weight: 500; }
ul { display: grid; gap: 0 2rem; margin: .25rem 0 0; padding: 0; list-style: none; }
.facade li { display: flex; align-items: center; gap: .75rem; max-width: none; min-height: 2.75rem; }
li a { display: flex; align-items: center; min-height: 2.75rem; color: inherit; font-weight: 600; text-underline-offset: 3px; }
.mark { display: grid; place-items: center; flex: none; width: 1.5rem; height: 1.5rem; border-radius: 50%; border: 1.5px solid var(--bord); }
.done { color: var(--gris); }
.done .mark { border-color: transparent; background: var(--sauge); color: var(--encre); }
.done .icon { width: 1rem; height: 1rem; }
@media (min-width: 48rem) { ul { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
