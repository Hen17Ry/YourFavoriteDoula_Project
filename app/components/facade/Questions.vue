<script setup lang="ts">
const { t, localeProperties } = useI18n()
const { prices } = useSite()
const landing = useLanding()
/** « {prix} » écrit le prix du groupe. Sans prix, une question qui le cite n'est pas montrée. */
const questions = computed(() => {
  const price = prices.value.group ? formatPrice(prices.value.group, localeProperties.value.language) : ''
  const rows = [...landing.value?.questions ?? [], ...landing.value?.refund ? [{ question: t('landing.faq.refund'), answer: landing.value.refund }] : []]
  return rows.map(row => ({ question: row.question, answer: row.answer }))
    .filter(({ question, answer }) => price || !`${question}${answer}`.includes('{prix}'))
    .map(({ question, answer }) => ({ question: question.replaceAll('{prix}', price), answer: answer.replaceAll('{prix}', price) }))
})
</script>

<template>
  <section
    v-if="questions.length"
    id="questions"
    class="questions"
  >
    <div class="cote">
      <h2>{{ t('landing.faq.title') }}</h2>
      <FacadeImage
        nom="boites"
        :largeur="1000"
        :hauteur="900"
      />
    </div>
    <div class="liste">
      <details
        v-for="{ question, answer } in questions"
        :key="question"
        name="questions"
      >
        <summary><h3>{{ question }}</h3></summary>
        <p>{{ answer }}</p>
      </details>
    </div>
  </section>
</template>

<style scoped>
/* Le carrelage du hall, sous la corde à linge */
.questions { position: relative; z-index: 3; padding: 5.5rem 1.25rem 4rem; background: conic-gradient(var(--lilas) 25%, var(--craie) 0 50%, var(--lilas) 0 75%, var(--craie) 0) 0 0 / 3rem 3rem repeat-x, var(--craie); }
h2 { font-size: clamp(2.125rem, 1.4rem + 2.6vw, 3.25rem); max-width: 9em; }
.cote :deep(img) { width: 100%; margin-top: 1.5rem; aspect-ratio: 10 / 7; object-fit: cover; }
.liste { margin-top: 1.5rem; }
details { border-bottom: 2px solid var(--rose-clair); }
summary { position: relative; display: flex; align-items: center; min-height: 4rem; padding: .75rem 3rem .75rem 0; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary:focus-visible { outline: 3px solid var(--encre); outline-offset: 3px; }
/* Une fente de boîte aux lettres, qui s'ouvre avec la réponse */
summary::after { content: ''; position: absolute; right: .25rem; top: 50%; width: 1.75rem; height: .5rem; border: 2px solid var(--prune); background: var(--craie); transform: translateY(-50%); transition: height .2s, background-color .2s; }
details[open] summary::after { height: 1.25rem; background: var(--rose-clair); }
h3 { font-size: 1.1875rem; font-weight: 600; line-height: 1.3; }
details p { padding: 0 2rem 1.5rem 0; max-width: 38em; }
@media (min-width: 40rem) and (max-width: 63.99rem) { .questions { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  .questions { display: grid; grid-template-columns: 5fr 6fr; gap: 5rem; align-items: start; padding: 9rem 3rem 8rem; }
  .cote { position: sticky; top: 6rem; }
  .liste { margin: 0; }
  h3 { font-size: 1.375rem; }
  summary { min-height: 5rem; }
}
</style>
