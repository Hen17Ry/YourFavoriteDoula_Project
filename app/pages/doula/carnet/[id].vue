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
    <DoulaClientTop
      :id="id"
      :name="shared?.firstName ?? ''"
      current="shared"
    />
    <div class="page">
      <p v-if="!shared || (!shared.plans.length && !shared.visits.length)">
        {{ text.doula.none }}
      </p>
      <template v-else>
        <p class="quiet">
          {{ text.doula.text }}
        </p>
        <section
          v-for="plan in shared.plans"
          :key="plan.id"
        >
          <h2>{{ text.plans[plan.type].sheet }}</h2>
          <p class="quiet">
            {{ since(plan) }}
          </p>
          <div
            v-for="group in groupThemes(plan.answers)"
            :key="group.theme"
          >
            <h3>{{ group.theme }}</h3>
            <div
              v-for="answer in group.items"
              :key="answer.promptId"
              class="line"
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
          <p class="quiet">
            {{ since(visit) }}
          </p>
          <NotebookVisitView :visit="visit" />
        </section>
      </template>
    </div>
  </SpaceShell>
</template>

<style scoped>
.page { display: grid; gap: 2rem; max-width: 46rem; }
.quiet { color: var(--gris); }
h3 { margin-top: 1rem; }
section { display: grid; gap: .5rem; }
section + section { padding-top: 1.75rem; border-top: 1px solid var(--trait); }
.line { padding: .5rem 0; }
.line > p { font-weight: 600; }
</style>
