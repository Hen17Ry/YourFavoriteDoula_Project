<script setup lang="ts">
definePageMeta({ access: 'admin' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('program.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/program')
const program = useKept(data, error)
const { data: counts, error: failed } = await useFetch('/api/admin/program')
const { min, totals } = useKept(counts, failed).value
const getTitle = (slug: string) => program.value.modules.find(module => module.slug === slug)?.title
const show = (n: number | null) => n === null ? t('program.totals.few', { n: min }) : t('program.totals.least', { n })
</script>

<template>
  <SpaceShell home="/admin">
    <h1>{{ t('program.title') }}</h1>
    <div class="two">
      <ProgramBuilding
        class="rooms"
        :modules="program.modules"
        :zone="program.zone"
        base="/admin/programme"
      />
      <section aria-labelledby="totals">
        <h2 id="totals">
          {{ t('program.totals.title') }}
        </h2>
        <p>{{ t('program.totals.text', { n: min }) }}</p>
        <dl>
          <div
            v-for="line in totals"
            :key="line.slug"
          >
            <dt>{{ getTitle(line.slug) }}</dt>
            <dd>{{ t('program.totals.started', { n: show(line.started) }) }}</dd>
            <dd>{{ t('program.totals.done', { n: show(line.done) }) }}</dd>
          </div>
        </dl>
      </section>
    </div>
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
h2 { font-size: 1.5rem; }
h2 + p { margin-top: .5rem; }
.two { display: grid; gap: 2rem; margin-top: 1.25rem; }
.rooms { margin-inline: -1.25rem; }
dl { margin: 1rem 0 0; }
dl > div { padding: .75rem 0; border-top: 2px solid var(--rose-clair); }
dt { font-weight: 600; }
dd { margin: 0; }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .rooms { max-width: 46rem; margin-inline: 0; } }
@media (min-width: 75rem) { .two { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 3rem; align-items: start; } }
</style>
