<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { emptyDraft, groupThemes } from '#shared/utils/notebook'
import type { Draft, Prompt } from '#shared/utils/notebook'

/** Les questions comme une mère les lira, l'une sous l'autre, pour l'administration et le relecteur. Rien ne s'enregistre. */
const { plan } = defineProps<{ plan: { opening: string, sheetNote: string, prompts: Prompt[] } | null, visits: { opening: string, kinds: string[], examples: string[] } | null }>()
const themes = computed(() => groupThemes(plan?.prompts ?? []))
const drafts = reactive<Record<string, Draft>>({})
</script>

<template>
  <div class="preview">
    <template v-if="plan">
      <p class="lead">
        {{ plan.opening }}
      </p>
      <section
        v-for="group in themes"
        :key="group.theme"
      >
        <h2>{{ group.theme }}</h2>
        <div
          v-for="prompt in group.items"
          :key="prompt.id"
        >
          <h3>{{ prompt.prompt }}</h3>
          <p v-if="prompt.help">
            {{ prompt.help }}
          </p>
          <NotebookField
            :model-value="drafts[prompt.id] ?? emptyDraft()"
            :prompt="prompt"
            @update:model-value="drafts[prompt.id] = $event"
          />
        </div>
      </section>
      <p>{{ plan.sheetNote }}</p>
    </template>
    <template v-if="visits">
      <h2>{{ text.visits }}</h2>
      <p class="lead">
        {{ visits.opening }}
      </p>
      <p>{{ text.visit.kindHelp.replace('{examples}', visits.kinds.join(', ')) }}</p>
      <h3>{{ text.visit.examples }}</h3>
      <ul>
        <li
          v-for="example in visits.examples"
          :key="example"
        >
          {{ example }}
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.preview, section, section > div { display: grid; gap: 1rem; }
.preview { max-width: 44rem; }
section { padding: 1rem 0; border-bottom: 8px solid var(--rose-clair); }
.lead { font-size: 1.1875rem; }
h2 { font-size: 1.5rem; }
h3 { font-size: 1.25rem; font-weight: 600; }
</style>
