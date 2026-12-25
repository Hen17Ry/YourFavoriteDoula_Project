<script setup lang="ts">
import text from '~~/i18n/pages/signes-alerte.fr.json'
import sources from '~~/i18n/pages/sources-alerte.json'
import { getContentStatus } from '#shared/utils/content'

definePageMeta({ access: 'public' })
const { t, localeProperties } = useI18n()
usePublicPage({ title: () => `${text.title} · ${t('home.title')}`, description: () => text.description })

interface Contact { number: string, tel: string, text: string, sms?: boolean }
const href = ({ sms, tel }: Contact) => `${sms ? 'sms' : 'tel'}:${tel}`
const formatDate = (date: string) => new Intl.DateTimeFormat(localeProperties.value.language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))
const review = getContent('alertSigns')
const ready = getContentStatus(review) === 'ready'

/**
 * La page arrive sans aucun autre JavaScript : voir routeRules dans nuxt.config.ts. Ces lignes proposent un pays
 * d'après le fuseau horaire. Rien n'est envoyé au serveur. Sans elles, les quatre numéros restent affichés.
 */
const guess = `(function(){try{var p={'Europe/Paris':'fr','Europe/Brussels':'be','Europe/Zurich':'ch','America/Toronto':'qc','America/Montreal':'qc'}[Intl.DateTimeFormat().resolvedOptions().timeZone];if(p&&!document.querySelector('[name=pays]:checked')){document.getElementById('pays-'+p).checked=true;document.getElementById('propose').hidden=false}}catch(e){}})()`
useHead({ script: [{ innerHTML: guess, tagPosition: 'bodyClose' }] })
</script>

<template>
  <div class="alert-page">
    <header>
      <a
        class="logo"
        href="/"
        :aria-label="`${t('home.title')}. ${text.back}`"
      ><img
        src="/logo/navbar.svg"
        width="2656"
        height="547"
        alt=""
      ></a>
      <a
        class="lien"
        href="/"
      >{{ text.back }}</a>
    </header>
    <main>
      <div
        id="numeros"
        class="numbers"
      >
        <h1>{{ text.title }}</h1>
        <p class="lead">
          {{ text.lead }}
        </p>
        <!-- Des boutons radio et du CSS : le choix marche sans JavaScript et sans connexion. -->
        <fieldset>
          <legend>{{ text.country }}</legend>
          <template
            v-for="{ id, name } in [...text.countries, { id: 'autre', name: text.other.name }]"
            :key="id"
          >
            <input
              :id="`pays-${id}`"
              type="radio"
              name="pays"
              :value="id"
              autocomplete="off"
            ><label :for="`pays-${id}`">{{ name }}</label>
          </template>
          <p
            id="propose"
            class="small"
            hidden
          >
            {{ text.guessed }}
          </p>
          <ul class="panel all">
            <li
              v-for="item in text.all"
              :key="item.country"
            >
              <a
                class="number"
                :href="`tel:${item.tel}`"
              ><strong>{{ item.number }}</strong> <span>{{ item.country }}</span></a>
            </li>
          </ul>
          <div
            v-for="country in text.countries"
            :key="country.id"
            class="panel"
            :class="country.id"
          >
            <h2 class="only-print">
              {{ country.name }}
            </h2>
            <ul>
              <li
                v-for="item in country.urgent"
                :key="item.number"
              >
                <a
                  class="number"
                  :href="href(item)"
                ><strong>{{ item.number }}</strong> <span>{{ item.text }}</span></a>
              </li>
            </ul>
            <p class="small">
              <a
                class="lien"
                href="#ecoute"
              >{{ text.listen }}</a>
            </p>
          </div>
          <p class="panel autre">
            {{ text.other.text }}
          </p>
          <!-- Les lignes d'écoute suivent le même choix, plus bas dans la page : voir .part.moral -->
        </fieldset>
        <p class="doula">
          {{ text.doula }}
        </p>
        <p
          class="review"
          :class="{ ready }"
        >
          {{ ready ? text.reviewed.replace('{name}', review.reviewedBy!).replace('{date}', formatDate(review.reviewedOn!)) : text.unreviewed }}
        </p>
      </div>

      <section
        v-for="part in text.parts"
        :id="part.id"
        :key="part.id"
        class="part"
      >
        <h2>{{ part.title }}</h2>
        <p
          v-for="word in part.words ?? []"
          :key="word.text"
          class="word"
        >
          {{ word.text }}
        </p>
        <div class="signs">
          <div class="now">
            <h3>{{ text.now }}</h3>
            <ul>
              <li
                v-for="sign in part.now"
                :key="sign.text"
              >
                {{ sign.text }}
              </li>
            </ul>
            <p
              v-if="part.nowNote"
              class="note"
            >
              {{ part.nowNote.text }}
            </p>
            <a
              class="lien"
              href="#numeros"
            >{{ text.numbers }}</a>
          </div>
          <div class="soon">
            <h3>{{ text.soon }}</h3>
            <ul>
              <li
                v-for="sign in part.soon"
                :key="sign.text"
              >
                {{ sign.text }}
              </li>
            </ul>
            <template v-if="part.extra">
              <h4>{{ part.extra.title }}</h4>
              <ul>
                <li
                  v-for="sign in part.extra.items"
                  :key="sign.text"
                >
                  {{ sign.text }}
                </li>
              </ul>
            </template>
          </div>
        </div>
        <div
          v-if="part.listen"
          id="ecoute"
          class="listen"
        >
          <h3>{{ text.listen }}</h3>
          <div
            v-for="country in text.countries"
            :key="country.id"
            :class="country.id"
          >
            <h4>{{ country.name }}</h4>
            <ul>
              <li
                v-for="item in country.listen"
                :key="item.number"
              >
                <a :href="href(item)"><strong>{{ item.number }}</strong></a> {{ item.text }}
              </li>
            </ul>
          </div>
        </div>
      </section>

      <div class="end">
        <p class="incomplete">
          {{ text.incomplete }}
        </p>
        <p class="no-print">
          {{ text.print }}
        </p>
        <details>
          <summary>{{ text.sourcesTitle }}</summary>
          <p>{{ text.sourcesText.replace('{date}', formatDate(sources.readOn)) }}</p>
          <ul>
            <li
              v-for="source in sources.list"
              :key="source.id"
            >
              <a
                :href="source.url"
                rel="noopener noreferrer"
              >{{ source.name }}</a>
            </li>
          </ul>
        </details>
      </div>
    </main>
  </div>
</template>

<style scoped>
/* Aucune image, aucune animation : des mots, des numéros et deux couleurs. */
header { display: flex; justify-content: space-between; align-items: center; padding: .375rem 1.25rem; }
.logo { display: inline-flex; align-items: center; }
.logo img { display: block; width: auto; height: 1.75rem; }
.numbers { padding: 1rem 1.25rem 1.5rem; background: var(--rose-clair); }
h1 { font-size: 2.25rem; }
.lead { margin-top: .25rem; font-size: 1.1875rem; font-weight: 600; }
fieldset { min-width: 0; margin: .875rem 0 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
input { position: absolute; opacity: 0; }
label { display: inline-flex; align-items: center; min-height: 2.75rem; margin: .375rem .5rem 0 0; padding: .25rem .875rem; background: var(--craie); border: 2px solid var(--prune); font-weight: 600; cursor: pointer; }
input:checked + label { background: var(--prune); color: var(--craie); }
input:focus-visible + label { outline: 3px solid var(--prune); outline-offset: 3px; }
.panel { display: none; margin-top: .875rem; }
.panel.all, #pays-fr:checked ~ .fr, #pays-be:checked ~ .be, #pays-ch:checked ~ .ch, #pays-qc:checked ~ .qc, #pays-autre:checked ~ .autre { display: block; }
input:checked ~ .panel.all { display: none; }
.panel.autre { font-size: 1.1875rem; font-weight: 600; }
.panel li { max-width: none; }
.panel li + li { margin-top: .5rem; }
.number { display: flex; align-items: center; gap: 1rem; min-height: 3.75rem; padding: .375rem 1.125rem; background: var(--prune); color: var(--craie); line-height: 1.25; }
.number strong { flex: none; min-width: 4.25rem; font-size: 2.125rem; line-height: 1; font-variant-numeric: tabular-nums; }
.small { margin-top: .5rem; font-size: 1rem; }
.doula { margin-top: 1rem; font-weight: 600; }
.review { margin-top: .5rem; font-size: 1rem; }
.only-print { display: none; }
.part { padding: 2.75rem 1.25rem 0; }
.part > h2 { font-size: 2rem; }
.word { margin-top: .75rem; font-size: 1.1875rem; font-weight: 500; }
.signs { display: grid; margin-top: 1.25rem; }
.now, .soon { padding: 1.5rem 1.25rem; }
.now { background: var(--prune); color: var(--craie); --focus: var(--craie); }
.soon { background: var(--beurre); }
h3 { font-size: 1.375rem; font-weight: 600; line-height: 1.2; }
h4 { margin: 1.5rem 0 0; font-size: 1.125rem; font-weight: 600; }
.signs li { padding: .5rem 0; border-top: 1px solid currentColor; font-weight: 500; }
.signs h3 + ul { margin-top: .875rem; }
.note { margin: .75rem 0; font-weight: 600; }
.listen { padding: 1.5rem 1.25rem; background: var(--lilas); }
.listen li { padding-top: .375rem; }
.listen a { display: inline-flex; align-items: center; margin-right: .375rem; font-size: 1.25rem; text-decoration: underline; text-underline-offset: 4px; }
.end { display: grid; gap: 1rem; padding: 2.75rem 1.25rem 4rem; }
.incomplete { font-size: 1.25rem; font-weight: 600; }
summary { display: flex; align-items: center; min-height: 2.75rem; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
details a { display: inline-flex; align-items: center; text-decoration: underline; text-underline-offset: 4px; }
@media (min-width: 40rem) { header, .numbers, .part, .end { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  header, .numbers, .part, .end { padding-inline: max(3.5rem, (100vw - 76rem) / 2); }
  .numbers { padding-block: 2.25rem 2.5rem; }
  h1 { font-size: 3.5rem; }
  .part { padding-top: 4.5rem; }
  .panel ul { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
  .numbers .panel li + li { margin: 0; }
  /* Une ligne de quatre numéros, tant qu'aucun pays n'est choisi */
  fieldset:not(:has(input:checked)) ul.all { display: grid; grid-template-columns: repeat(4, 1fr); gap: .75rem; }
  .signs { grid-template-columns: 1fr 1fr; }
  .now, .soon, .listen { padding: 2rem 2.25rem; }
  .listen { display: grid; grid-template-columns: 1fr 1fr; column-gap: 4.5rem; }
  .listen h3 { grid-column: 1 / -1; }
}
/* Sur papier : tous les pays, tous les numéros, de l'encre seulement. */
@media print {
  header .lien, fieldset > label, legend, .small, .no-print, .signs .lien, details { display: none; }
  .panel, .only-print { display: block; }
  .panel.all, input:checked ~ .panel.all { display: none; }
  .panel, .signs > div, li { break-inside: avoid; }
  h2, h3 { break-after: avoid; }
  .numbers, .part, .end, header { padding: .25cm 0; background: none; }
  .now, .soon, .listen, .number { padding: .2cm .3cm; background: none; color: #3a2e4a; border: 1px solid #3a2e4a; }
  .number { min-height: 0; margin-top: .1cm; border: 0; padding: 0; }
  .number strong, h1 { font-size: 1.25rem; }
  .only-print, .part > h2, h3 { font-size: 1.0625rem; }
  .signs { grid-template-columns: 1fr 1fr; }
  .signs li { padding: .05cm 0; border: 0; }
  fieldset { display: grid; grid-template-columns: 1fr 1fr; gap: 0 1cm; }
  .panel { margin-top: .2cm; }
  .panel.autre { grid-column: 1 / -1; }
  .listen { display: grid; grid-template-columns: 1fr 1fr; gap: 0 1cm; }
  .listen h3 { grid-column: 1 / -1; }
  .listen a, .logo { min-height: 0; font-size: 1rem; }
  .listen h4, .signs h4 { margin-top: .2cm; font-size: .875rem; }
  .part { padding-top: .35cm; }
  .signs, .word { margin-top: .15cm; }
  .lead, .word, .panel.autre, .incomplete { font-size: .875rem; }
  .signs h3 + ul { margin-top: .1cm; }
  .alert-page { font-size: .8125rem; line-height: 1.3; }
}
</style>
