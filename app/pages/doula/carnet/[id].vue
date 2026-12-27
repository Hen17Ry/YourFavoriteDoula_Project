<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { groupThemes } from '#shared/utils/notebook'
import { formatDate } from '#shared/utils/zones'

/** Lecture seule. Chaque visite relit ce qui est partagé maintenant. */
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.clients.shared')} · ${t('home.title')}`, robots: 'noindex' })
const id = useRoute().params.id as string
const { data, error, refresh } = await useFetch('/api/doula/clients/notebook', { query: { id } })
if (error.value) throw createError({ status: error.value.statusCode ?? 503, fatal: true })
/** Partage arrêté pendant qu'elle lit : au retour sur l'onglet, l'écran se vide. */
const shared = computed(() => error.value ? null : data.value)
const look = () => document.visibilityState === 'visible' && void refresh()
onMounted(() => document.addEventListener('visibilitychange', look))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', look))
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const since = (item: { since: string, updatedAt: string }) => text.doula.since.replace('{date}', formatDate(Date.parse(item.since), zone)).replace('{changed}', formatDate(Date.parse(item.updatedAt), zone))
</script>

<template>
  <SpaceShell home="/doula">
    <div class="page">
      <NuxtLink
        class="lien back"
        :to="`/doula/clientes/${id}`"
      ><span
        class="icon icon-back"
        aria-hidden="true"
      />{{ text.doula.back }}</NuxtLink>
      <h1>{{ text.doula.title.replace('{name}', shared?.firstName ?? '') }}</h1>
      <p v-if="!shared || (!shared.plans.length && !shared.visits.length)">
        {{ text.doula.none }}
      </p>
      <template v-else>
        <p>{{ text.doula.text }}</p>
        <NuxtLink
          class="lien"
          :to="`/doula/messages/${id}`"
        >{{ text.doula.write }}</NuxtLink>
        <section
          v-for="plan in shared.plans"
          :key="plan.id"
        >
          <h2>{{ text.plans[plan.type].sheet }}</h2>
          <p>{{ since(plan) }}</p>
          <div
            v-for="group in groupThemes(plan.answers)"
            :key="group.theme"
          >
            <h3>{{ group.theme }}</h3>
            <div
              v-for="answer in group.items"
              :key="answer.promptId"
              class="row"
            >
              <p>{{ answer.prompt }}</p>
              <NotebookAnswer :answer="answer" />
            </div>
          </div>
        </section>
        <section
          v-for="visit in shared.visits"
          :key="visit.id"
          class="visit"
        >
          <h2>{{ text.visit.untitled }}</h2>
          <p>{{ since(visit) }}</p>
          <NotebookVisitView :visit="visit" />
        </section>
      </template>
    </div>
  </SpaceShell>
</template>

<style scoped>
.page { display: grid; justify-items: start; gap: 1.25rem; max-width: 44rem; }
.back { gap: .5rem; }
h1 { font-size: 1.875rem; }
h2 { font-size: 1.5rem; }
h3 { margin-top: 1rem; font-size: 1.25rem; font-weight: 600; }
section { display: grid; gap: .5rem; width: 100%; padding-bottom: 1.25rem; border-bottom: 8px solid var(--rose-clair); }
.visit { border-color: var(--brume); }
.row { padding: .5rem 0; }
.row > p { font-weight: 600; }
@media (min-width: 48rem) { h1 { font-size: 2.5rem; } }
</style>
