<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error } = await useFetch('/api/doula/overview')
if (error.value) throw createError({ status: error.value.statusCode ?? 503, fatal: true })
// Invitée depuis peu, ou de retour : l'installation d'abord
if (!data.value!.ready) await navigateTo('/doula/installation')
</script>

<template>
  <SpaceHome
    home="/doula"
    :title="t('doula.hello', { name: data!.firstName })"
  >
    <div
      v-if="data!.missing"
      class="missing"
    >
      <p>{{ t(`doula.missing.${data!.missing}`) }}</p>
      <NuxtLink
        class="btn"
        to="/doula/disponibilites"
      >{{ t('doula.missingAction') }}</NuxtLink>
    </div>
    <template v-if="data!.calls.length || !data!.missing">
      <h2>{{ t('doula.next') }}</h2>
      <ul v-if="data!.calls.length">
        <li
          v-for="call in data!.calls"
          :key="call.id"
        >
          <strong>{{ formatMoment(Date.parse(call.startsAt), data!.timezone) }}</strong>
          <span>{{ call.firstName }}, {{ t(call.channel === 'PHONE' ? 'doula.calls.phone' : 'doula.calls.video').toLowerCase() }}</span>
        </li>
      </ul>
      <p v-else>
        {{ t('doula.none') }} {{ t('doula.open') }}
      </p>
      <NuxtLink
        class="lien"
        to="/doula/appels"
      >{{ t('doula.allCalls') }}</NuxtLink>
    </template>
  </SpaceHome>
</template>

<style scoped>
.missing { display: grid; gap: 1.25rem; justify-items: start; margin-top: 1rem; }
h2 { margin-top: 2rem; font-size: 1.5rem; }
ul { margin: .75rem 0; }
li { display: grid; padding: .875rem 0; border-top: 2px solid var(--rose-clair); }
li strong::first-letter { text-transform: uppercase; }
li strong { font-size: 1.1875rem; font-weight: 600; }
h2 + p { margin: .75rem 0; }
@media (min-width: 48rem) { li { grid-template-columns: 22rem 1fr; align-items: baseline; } }
</style>
