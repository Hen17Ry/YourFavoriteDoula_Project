<script setup lang="ts">
import type { Landing } from '~~/server/utils/contents/published'
import text from '~~/i18n/pages/editeur.fr.json'
import type { LegalKey } from '#shared/utils/content-fields'

/** Le brouillon dans les vrais écrans du site. Une fenêtre étroite montre le téléphone, une large l'ordinateur. */
const { id } = defineProps<{ id: string }>()
useSeoMeta({ title: text.previewPage.title, robots: 'noindex' })
const { data, error, refresh } = await useFetch('/api/contents/preview', { query: { id } })
const preview = useKept(data, error)
const landing = computed(() => preview.value.landing)
provide(previewLandingKey, landing as Ref<Landing | null>)
/** Chaque enregistrement redessine tout : les écrans du site lisent leur texte une seule fois. */
const round = ref(0)
let channel: BroadcastChannel | undefined
onMounted(() => {
  channel = new BroadcastChannel('apercu')
  channel.onmessage = async ({ data: changed }) => {
    if (changed !== id) return
    await refresh()
    round.value++
  }
})
onBeforeUnmount(() => channel?.close())
function hold(event: MouseEvent) {
  const link = (event.target as HTMLElement).closest('a')
  if (!link || link.getAttribute('href')?.startsWith('#') || link.getAttribute('href')?.startsWith('/api/files/')) return
  event.preventDefault()
  event.stopPropagation()
}
/** Une fenêtre ouverte par un script peut changer de largeur. Un onglet ne bouge pas, et ces boutons ne s'affichent pas. */
const canResize = ref(false)
onMounted(() => canResize.value = Boolean(window.opener) && matchMedia('(min-width: 1px)').matches && screen.availWidth > 900)
const resize = (width: number) => window.resizeTo(Math.min(width, screen.availWidth), Math.min(900, screen.availHeight))
</script>

<template>
  <div>
    <div
      class="ruban"
      :class="{ low: preview.legal || preview.article }"
    >
      <p>{{ text.previewPage.draft }} {{ text.previewPage.refresh }}</p>
      <div v-if="canResize">
        <button
          class="lien"
          type="button"
          @click="resize(400)"
        >
          {{ text.previewPage.phone }}
        </button>
        <button
          class="lien"
          type="button"
          @click="resize(1440)"
        >
          {{ text.previewPage.computer }}
        </button>
      </div>
    </div>
    <div
      :key="round"
      @click.capture="hold"
    >
      <ProgramModule
        v-if="preview.module"
        home="/espace"
        :preview="preview.module"
      />
      <SpaceShell
        v-else-if="preview.weekly"
        home="/espace"
        night
      >
        <div class="week">
          <ProgramLightSwitch /><p v-if="!preview.weekly.title && !preview.weekly.body">
            {{ text.previewPage.empty }}
          </p><MotherWeekly
            v-else
            :weekly="preview.weekly"
          />
        </div>
      </SpaceShell>
      <SpaceShell
        v-else-if="preview.listening"
        home="/espace"
        night
        calm
      >
        <div class="week">
          <ProgramLightSwitch /><PauseListening
            country="FR"
            :preview="preview.listening"
          />
        </div>
      </SpaceShell>
      <SpaceShell
        v-else-if="preview.plan || preview.visits"
        home="/espace"
        night
      >
        <NotebookPreview
          :plan="preview.plan"
          :visits="preview.visits"
        />
      </SpaceShell>
      <PublicPage
        v-else-if="preview.article"
        :title="preview.article.title"
        :lead="preview.article.excerpt"
      >
        <ArticleFull :article="preview.article" />
      </PublicPage>
      <AlertSigns
        v-else-if="preview.alert"
        v-bind="preview.alert"
      />
      <LegalPage
        v-else-if="preview.legal"
        :page="(preview.kind === 'LEGAL' ? preview.key : 'legal:mentions') as LegalKey"
        :preview="preview.legal"
      />
      <template v-else-if="preview.profile">
        <FacadeDoula
          v-if="preview.profile.portrait"
          :fiches="[{ ...preview.profile, portrait: preview.profile.portrait }]"
        />
        <p
          v-else
          class="week"
        >
          {{ text.previewPage.noPhoto }}
        </p>
      </template>
      <template v-else-if="preview.landing">
        <FacadeProgramme v-if="preview.key === 'site:programme'" />
        <FacadeGroupe v-else-if="preview.key === 'site:seance'" />
        <FacadeQuestions v-else-if="preview.key === 'site:questions'" />
        <template v-else-if="preview.key === 'site:role'">
          <FacadeDoula /><FacadeAide />
        </template>
        <template v-else>
          <FacadeOffres /><FacadeQuestions />
        </template>
      </template>
      <div
        v-else-if="preview.team"
        class="week"
      >
        <h1>{{ preview.team.urgentTitle }}</h1>
        <p>{{ preview.team.urgentBody }}</p>
        <template
          v-for="template in preview.team.templates"
          :key="template.title"
        >
          <h2>{{ template.title }}</h2><p>{{ template.body }}</p>
        </template>
        <h2>{{ getFieldWords('helpProcedure').label }}</h2>
        <ol>
          <li
            v-for="line in preview.team.helpProcedure"
            :key="line"
          >
            {{ line }}
          </li>
        </ol>
        <h2>{{ getFieldWords('pauseHelp').label }}</h2>
        <p>{{ preview.team.pauseHelp }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ruban { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 1.5rem; padding: .5rem 1.25rem; background: var(--prune); color: var(--craie); --focus: var(--craie); font-size: 1rem; }
/* L'en-tête de ces pages reste en haut : le bandeau passe en bas */
.low { position: fixed; inset: auto 0 0; z-index: 30; }
.ruban div { display: flex; gap: 1.25rem; }
.week { display: grid; justify-items: start; gap: 1.5rem; max-width: 46rem; padding: 1.5rem 1.25rem; }
.week p { white-space: pre-wrap; }
</style>
