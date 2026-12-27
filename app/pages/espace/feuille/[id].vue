<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { formatDate } from '#shared/utils/zones'

/** Un aperçu, puis l'impression du navigateur. L'adresse ne contient qu'un numéro, et le titre donne son nom au fichier : il ne dit rien. */
definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => t('home.title'), robots: 'noindex' })
const { data, error } = await useFetch('/api/mother/notebook/sheet', { query: { id: useRoute().params.id as string } })
const sheet = useKept(data, error)
const { plan, visit } = sheet.value
const parts = plan ? toPlanParts(plan.answers) : toVisitParts(visit!)
const head = plan ? { title: text.plans[plan.type].sheet, details: '' } : getVisitTitle(visit!)
const by = text.sheet.by.replace('{name}', sheet.value.firstName).replace('{date}', formatDate(Date.now(), sheet.value.timezone))
const back = plan ? plan.type === 'BIRTH' ? '/espace/carnet/naissance' : '/espace/carnet/apres' : `/espace/carnet/rendez-vous/${visit!.id}`

const paper = ref(sheet.value.paper)
const left = ref<string[]>([])
const shown = computed(() => parts.map(part => ({ ...part, lines: part.lines.filter(({ key }) => !left.value.includes(key)) })).filter(({ lines }) => lines.length))
const props = computed(() => ({ ...head, by, note: plan?.note ?? '', parts: shown.value }))

/** Mesurée sur une copie cachée, à la largeur exacte du papier. */
const copy = useTemplateRef('copy'), ruler = useTemplateRef('ruler')
const pages = ref(0), loose = ref<string[]>([])
async function measure() {
  await document.fonts.ready
  await nextTick()
  if (!copy.value || !ruler.value) return
  const blocks = [...copy.value.querySelectorAll('[data-block]')].map((block) => {
    const { top, bottom } = block.getBoundingClientRect()
    return { key: (block as HTMLElement).dataset.block ?? '', top, bottom }
  })
  const { height } = ruler.value.getBoundingClientRect()
  loose.value = blocks.filter(block => isLoose(block, height)).map(({ key }) => key)
  pages.value = countPages(blocks, height, parseFloat(getComputedStyle(copy.value.querySelector('.sheet')!).lineHeight))
}
onMounted(measure)
watch([paper, shown], measure)
const print = () => window.print()
</script>

<template>
  <div
    class="desk"
    :class="paper"
  >
    <div class="tools">
      <NuxtLink
        class="lien back"
        :to="back"
      ><span
        class="icon icon-back"
        aria-hidden="true"
      />{{ text.sheet.back }}</NuxtLink>
      <template v-if="parts.length">
        <p>{{ text.sheet.text }}</p>
        <fieldset>
          <legend>{{ text.sheet.paper }}</legend>
          <label
            v-for="(name, key) in text.sheet.papers"
            :key="key"
            class="check"
          ><input
            v-model="paper"
            type="radio"
            name="paper"
            :value="key"
          > <span>{{ name }}</span></label>
        </fieldset>
        <div
          role="status"
          :class="{ notice: pages > 2 }"
        >
          <p v-if="pages">
            {{ pages === 1 ? text.sheet.page : text.sheet.pages.replace('{n}', String(pages)) }}
          </p>
          <p
            v-if="pages > 2"
            class="long"
          >
            {{ text.sheet.long }}
          </p>
        </div>
        <button
          class="btn"
          type="button"
          @click="print"
        >
          {{ text.sheet.print }}
        </button>
        <details :open="pages > 2 || undefined">
          <summary>{{ text.sheet.choose }}</summary>
          <p>{{ text.sheet.chooseText }}</p>
          <fieldset
            v-for="part in parts"
            :key="part.title"
          >
            <legend>{{ part.title }}</legend>
            <label
              v-for="line in part.lines"
              :key="line.key"
              class="check"
            ><input
              type="checkbox"
              :checked="!left.includes(line.key)"
              @change="left = ($event.target as HTMLInputElement).checked ? left.filter(key => key !== line.key) : [...left, line.key]"
            > <span>{{ line.label || part.title }}</span></label>
          </fieldset>
        </details>
      </template>
      <p v-else>
        {{ text.sheet.empty }}
      </p>
    </div>
    <main
      v-if="parts.length"
      class="paper"
    >
      <NotebookSheet
        v-bind="props"
        :loose="loose"
      />
    </main>
    <div
      class="measure"
      aria-hidden="true"
      inert
    >
      <div
        ref="ruler"
        class="ruler"
      />
      <div ref="copy">
        <NotebookSheet
          v-bind="props"
          aria-hidden="true"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.desk { --large: 178mm; --haut: 265mm; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2rem; padding: 1.25rem; }
.desk.letter { --large: 183.9mm; --haut: 247.4mm; }
.tools { display: grid; justify-items: start; align-content: start; gap: 1rem; }
.back { gap: .5rem; }
fieldset { margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
.notice { margin: 0; }
.long { margin-top: .5rem; font-weight: 400; }
summary { min-height: 2.75rem; padding: .5rem 0; font-weight: 600; cursor: pointer; }
details fieldset { margin-top: 1rem; }
/* La feuille posée sur l'appui de la fenêtre */
.paper { padding: 1.25rem; background: #fff; border: 2px solid var(--rose-clair); border-bottom: 12px solid var(--rose); }
.measure { position: absolute; left: 0; top: 0; width: 0; height: 0; overflow: hidden; visibility: hidden; }
.measure > * { width: var(--large); }
.ruler { height: var(--haut); }
@media (min-width: 48rem) { .desk { padding: 2rem 3rem; } .paper { padding: 16mm; width: calc(var(--large) + 32mm); max-width: 100%; } }
@media (min-width: 80rem) { .desk { grid-template-columns: minmax(18rem, 1fr) auto; justify-content: center; gap: 3rem; max-width: 84rem; margin: 0 auto; } }
/* Des pages nommées : ces réglages ne touchent aucune autre page du site */
@page feuille-a4 { size: A4; margin: 16mm; }
@page feuille-letter { size: letter; margin: 16mm; }
@media print {
  .tools, .measure { display: none; }
  .desk { display: block; max-width: none; padding: 0; }
  .paper { width: auto; padding: 0; border: 0; }
}
</style>

<style>
@media print {
  /* Toute la page, sinon le navigateur ajoute une feuille blanche au format d'origine */
  body:has(.desk.a4) { page: feuille-a4; }
  body:has(.desk.letter) { page: feuille-letter; }
  .facade:has(.desk) { min-height: 0; background: #fff; }
  .facade:has(.desk) > :not(.desk) { display: none; }
}
</style>
