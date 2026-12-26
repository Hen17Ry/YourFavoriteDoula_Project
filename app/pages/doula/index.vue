<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

/** Deux questions : qui attend une réponse, et quel est mon prochain rendez-vous. */
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error } = await useFetch('/api/doula/overview')
const home = useKept(data, error)
// Invitée depuis peu, ou de retour : l'installation d'abord
if (!home.value.ready) await navigateTo('/doula/installation')
const next = computed(() => home.value.events[0])
const link = (event: typeof home.value.events[number]) => event.url ?? (event.kind === 'call' ? '/doula/appels' : '/doula/rendez-vous')
</script>

<template>
  <SpaceHome
    home="/doula"
    :title="t('doula.hello', { name: home.firstName })"
  >
    <div
      v-if="home.missing"
      class="missing"
    >
      <p>{{ t(`doula.missing.${home.missing}`) }}</p>
      <NuxtLink
        class="btn"
        to="/doula/disponibilites"
      >{{ t('doula.missingAction') }}</NuxtLink>
    </div>
    <p
      v-if="home.toMark"
      class="notice"
    >
      {{ t('doula.toMark', { n: home.toMark }, home.toMark) }} <NuxtLink
        class="lien"
        to="/doula/rendez-vous"
      >{{ t('doula.mark') }}</NuxtLink>
    </p>
    <div class="questions">
      <section aria-labelledby="waiting">
        <h2 id="waiting">
          {{ t('doula.waiting') }}
        </h2>
        <p v-if="!home.waiting.length">
          {{ t('doula.nobodyWaits') }}
        </p>
        <ul v-else>
          <li
            v-for="thread in home.waiting"
            :key="thread.id"
          >
            <NuxtLink
              class="who"
              :to="`/doula/messages/${thread.id}`"
              :aria-label="`${t('doula.reply')} : ${thread.firstName}`"
            ><strong>{{ thread.firstName }}</strong> <span>{{ t('doula.since', { when: formatMoment(Date.parse(thread.waitingSince!), home.timezone) }) }}</span></NuxtLink>
            <p
              v-if="thread.isLate"
              class="tag"
            >
              {{ t('doula.late') }}
            </p>
          </li>
        </ul>
        <NuxtLink
          class="lien"
          to="/doula/messages"
        >{{ t('doula.messages.back') }}</NuxtLink>
      </section>
      <section aria-labelledby="next">
        <h2 id="next">
          {{ t('doula.next') }}
        </h2>
        <p v-if="!next">
          {{ t('doula.none') }} <template v-if="!home.missing">
            {{ t('doula.open') }}
          </template>
        </p>
        <template v-else>
          <NuxtLink
            class="who next"
            :to="link(next)"
          ><strong>{{ formatMoment(Date.parse(next.startsAt), home.timezone) }}</strong> <span>{{ t(`doula.kinds.${next.kind}`) }}, {{ next.name }}</span></NuxtLink>
          <template v-if="home.events.length > 1">
            <h3>{{ t('doula.then') }}</h3>
            <ul>
              <li
                v-for="event in home.events.slice(1)"
                :key="event.id"
              >
                <NuxtLink
                  class="who"
                  :to="link(event)"
                ><strong>{{ formatMoment(Date.parse(event.startsAt), home.timezone) }}</strong> <span>{{ t(`doula.kinds.${event.kind}`) }}, {{ event.name }}</span></NuxtLink>
              </li>
            </ul>
          </template>
        </template>
        <NuxtLink
          class="lien"
          to="/doula/rendez-vous"
        >{{ t('doula.seeAgenda') }}</NuxtLink>
      </section>
    </div>
  </SpaceHome>
</template>

<style scoped>
.missing { display: grid; gap: 1.25rem; justify-items: start; margin-top: 1rem; }
.notice { margin: 1.25rem 0 0; }
.questions { display: grid; gap: 2rem; margin-top: 1.75rem; }
h2 { font-size: 1.5rem; }
h3 { margin-top: 1rem; font-size: 1.0625rem; font-weight: 600; }
h2 + p { margin: .75rem 0; }
ul { margin: .75rem 0; }
li { padding: .25rem 0 .625rem; border-top: 2px solid var(--rose-clair); }
.who { display: grid; align-content: center; min-height: 3.5rem; padding: .375rem 0; color: inherit; }
.who strong { font-size: 1.125rem; font-weight: 600; text-decoration: underline; text-underline-offset: 5px; }
.who strong::first-letter { text-transform: uppercase; }
.next { margin: .75rem 0; padding: 1rem; background: var(--rose-peche); border-left: 6px solid var(--action); }
.next strong { font-size: 1.375rem; line-height: 1.25; }
.tag { width: fit-content; padding: 0 .5rem; font-weight: 600; background: var(--beurre); }
@media (min-width: 64rem) { .questions { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3rem; } }
</style>
