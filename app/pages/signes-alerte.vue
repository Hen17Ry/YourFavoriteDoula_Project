<script setup lang="ts">
import words from '~~/i18n/pages/signes-alerte.fr.json'

definePageMeta({ access: 'public' })
const { t } = useI18n()
/** La version approuvée, ou la réserve du serveur si la base est en panne : cette page ne répond jamais par une erreur. */
const { data } = await useFetch('/api/content/alert', { key: 'alert' })
if (!data.value) throw createError({ statusCode: 503, statusMessage: 'Service Unavailable', fatal: true })
usePublicPage({ title: () => `${words.title} · ${t('home.title')}`, description: () => words.description })

/**
 * La page arrive sans aucun autre JavaScript : voir routeRules dans nuxt.config.ts. Ces lignes proposent un pays
 * d'après le fuseau horaire. Rien n'est envoyé au serveur. Sans elles, les quatre numéros restent affichés.
 */
const guess = `(function(){try{var p={'Europe/Paris':'fr','Europe/Brussels':'be','Europe/Zurich':'ch','America/Toronto':'qc','America/Montreal':'qc'}[Intl.DateTimeFormat().resolvedOptions().timeZone];if(p&&!document.querySelector('[name=pays]:checked')){document.getElementById('pays-'+p).checked=true;document.getElementById('propose').hidden=false}}catch(e){}})()`
useHead({ script: [{ innerHTML: guess, tagPosition: 'bodyClose' }] })
</script>

<template>
  <AlertSigns
    v-if="data"
    v-bind="data"
  />
</template>
