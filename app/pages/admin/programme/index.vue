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
    <UiTop :title="t('space.steps')">
      <template #action>
        <NuxtLink
          class="btn"
          to="/admin/contenus"
        >
          {{ t('admin.program.edit') }}
        </NuxtLink>
      </template>
    </UiTop>
    <div class="cols">
      <ProgramSteps
        :modules="program.modules"
        :zone="program.zone"
        base="/admin/programme"
        team
      />
      <section aria-labelledby="totals">
        <h2 id="totals">
          {{ t('program.totals.title') }}
        </h2>
        <p class="quiet">
          {{ t('program.totals.text', { n: min }) }}
        </p>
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
.cols { margin-top: 0; }
.quiet { margin-top: .375rem; color: var(--gris); }
dl { margin: .75rem 0 0; }
dl > div { padding: .75rem 0; border-top: 1px solid var(--trait); }
dt { font-weight: 600; }
dd { margin: 0; color: var(--gris); }
</style>
