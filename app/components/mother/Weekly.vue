<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'

/** Le message de la semaine, ou comment le recevoir. Jamais plus qu'une phrase quand il manque quelque chose. */
defineProps<{ weekly: NonNullable<InternalApi['/api/mother/overview']['get']['weekly']> }>()
const { t } = useI18n()
</script>

<template>
  <section>
    <h2>{{ weekly.state === 'message' ? weekly.title : t('mother.weekly.title') }}</h2>
    <template v-if="weekly.state === 'message'">
      <p
        v-for="(line, index) in weekly.body.split(/\n+/)"
        :key="index"
      >
        {{ line }}
      </p>
      <p
        v-if="weekly.action"
        class="action"
      >
        {{ weekly.action }}
      </p>
      <NuxtLink
        v-if="weekly.link"
        class="lien"
        :to="weekly.link"
        :external="!weekly.link.startsWith('/espace')"
      >{{ t('mother.weekly.open') }}</NuxtLink>
    </template>
    <template v-else>
      <p>{{ t(`mother.weekly.${weekly.state}`) }}</p>
      <NuxtLink
        class="lien"
        :to="`/espace/compte?ouvrir=${weekly.state === 'date' ? 'dates' : 'semaine'}`"
      >{{ t(`mother.weekly.${weekly.state}Link`) }}</NuxtLink>
    </template>
  </section>
</template>

<style scoped>
h2 { font-size: 1.25rem; }
p { margin-top: .375rem; }
.action { font-weight: 600; }
</style>
