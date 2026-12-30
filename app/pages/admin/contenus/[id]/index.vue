<script setup lang="ts">
import contents from '~~/i18n/pages/contenus.fr.json'
import text from '~~/i18n/pages/editeur.fr.json'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const id = useRoute().params.id as string
useSeoMeta({ title: () => `${text.list.title} · ${t('home.title')}`, robots: 'noindex' })
/** À gauche, les textes de la même sorte. Pas bloquant : l'éditeur marche sans ce plan. */
const { data } = await useFetch('/api/admin/contents', { retry: 0 })
const kind = computed(() => data.value?.find(line => line.id === id)?.kind)
const plan = computed(() => data.value?.filter(line => line.kind === kind.value) ?? [])
const stateOf = ({ isOnline, state, hasChanges, isEmpty }: typeof plan.value[number]) => isOnline && !hasChanges ? text.states.ONLINE : isEmpty && state === 'DRAFT' ? text.list.empty : text.states[state]
</script>

<template>
  <SpaceShell
    home="/admin"
    wide
  >
    <ContentEditor
      :id="id"
      home="/admin"
      :preview="`/admin/contenus/${id}/apercu`"
    >
      <template
        v-if="kind && plan.length > 1"
        #plan
      >
        <UiSide
          :label="contents.kinds[kind]"
          :items="plan.map(line => ({ to: `/admin/contenus/${line.id}`, label: line.name, detail: stateOf(line), current: line.id === id }))"
        />
      </template>
    </ContentEditor>
  </SpaceShell>
</template>
