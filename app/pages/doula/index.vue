<script setup lang="ts">
import { formatDate, formatMoment } from '#shared/utils/zones'

/** Aujourd'hui : son prochain rendez-vous, sa journée, ce qui attend un geste d'elle, les mères qu'elle suit. */
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('space.today')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error } = await useFetch('/api/doula/overview')
const home = useKept(data, error)
// Invitée depuis peu, ou de retour : l'installation d'abord
if (!home.value.ready) await navigateTo('/doula/installation')
const next = computed(() => home.value.next)
const todo = computed(() => home.value.toConclude.length + home.value.waiting.length + (home.value.toMark ? 1 : 0) + (home.value.missing ? 1 : 0))
const when = (date: string) => formatMoment(Date.parse(date), home.value.timezone)
const wait = computed(() => {
  if (!next.value) return ''
  const minutes = Math.round((Date.parse(next.value.startsAt) - Date.parse(home.value.now)) / 60_000)
  return minutes <= 0 ? t('doula.now') : minutes < 60 ? t('doula.inMinutes', { n: minutes }, minutes) : when(next.value.startsAt)
})
/** Une heure avant : la salle. Plus tôt, la fiche ou le groupe pour se préparer. */
const isSoon = computed(() => next.value && Date.parse(next.value.startsAt) - Date.parse(home.value.now) < 3_600_000)
const TINTS = ['rose', 'beurre', 'sauge', 'lilas', 'brume', 'abricot'] as const
</script>

<template>
  <SpaceShell home="/doula">
    <UiTop
      :title="t('doula.hello', { name: home.firstName })"
      :text="`${formatDate(Date.parse(home.now), home.timezone)}. ${t('doula.dayCount', { n: home.day.length }, home.day.length)} ${t('doula.todoCount', { n: todo }, todo)}`"
    >
      <template #action>
        <NuxtLink
          class="btn line"
          to="/doula/agenda/horaires"
        >
          {{ t('doula.editHours') }}
        </NuxtLink>
      </template>
    </UiTop>
    <section
      v-if="next"
      class="next teinte-brume"
      aria-labelledby="next"
    >
      <span
        class="av"
        aria-hidden="true"
      >{{ next.name.charAt(0).toUpperCase() }}</span>
      <div>
        <h2 id="next">
          {{ t(`doula.nextWith.${next.kind}`, { name: next.name }) }}
        </h2>
        <p>{{ wait }}</p>
      </div>
      <a
        v-if="isSoon && next.joinUrl"
        class="btn"
        :href="next.joinUrl"
        target="_blank"
        rel="noopener noreferrer"
      ><span
        class="icon icon-camera"
        aria-hidden="true"
      />{{ t('doula.calls.join') }}</a>
      <NuxtLink
        v-else
        class="btn"
        :to="next.to"
      >
        {{ t(`doula.prepare.${next.kind}`) }}
      </NuxtLink>
    </section>
    <div class="cols">
      <section aria-labelledby="day">
        <h2 id="day">
          {{ t('doula.day') }}
        </h2>
        <DoulaDay
          v-if="home.day.length"
          :events="home.day"
          :zone="home.timezone"
          :now="home.now"
        />
        <template v-else>
          <p class="quiet">
            {{ t('doula.dayNone') }}
          </p>
          <NuxtLink
            class="lien"
            to="/doula/agenda"
          >
            {{ t('doula.seeAgenda') }}
          </NuxtLink>
        </template>
      </section>
      <div class="stack-l">
        <section aria-labelledby="todo">
          <h2 id="todo">
            {{ t('doula.todo') }}
          </h2>
          <p
            v-if="!todo"
            class="quiet"
          >
            {{ t('doula.todoNone') }}
          </p>
          <div class="rows">
            <UiRow
              v-if="home.missing"
              :title="t('doula.missingTitle')"
              :text="t(`doula.missing.${home.missing}`)"
              icon="calendar"
              tint="beurre"
            >
              <template #action>
                <NuxtLink
                  class="btn small"
                  to="/doula/agenda/horaires"
                >
                  {{ t('doula.missingAction') }}
                </NuxtLink>
              </template>
            </UiRow>
            <UiRow
              v-for="call in home.toConclude"
              :key="call.id"
              :title="t('doula.conclude', { name: call.firstName })"
              :text="t('doula.concludeText')"
              icon="pencil"
              tint="abricot"
            >
              <template #action>
                <NuxtLink
                  class="btn small"
                  :to="`/doula/agenda/appels?appel=${call.id}`"
                  :aria-label="t('doula.conclude', { name: call.firstName })"
                >
                  {{ t('doula.concludeAction') }}
                </NuxtLink>
              </template>
            </UiRow>
            <UiRow
              v-for="thread in home.waiting"
              :key="thread.id"
              :title="t('doula.answer', { name: thread.firstName })"
              :text="t('doula.since', { when: when(thread.waitingSince!) })"
              icon="chat"
              tint="sauge"
            >
              <p
                v-if="thread.isLate"
                class="tag teinte-beurre"
              >
                {{ t('doula.late') }}
              </p>
              <template #action>
                <NuxtLink
                  class="btn line small"
                  :to="`/doula/messages/${thread.id}`"
                  :aria-label="t('doula.answer', { name: thread.firstName })"
                >
                  {{ t('doula.reply') }}
                </NuxtLink>
              </template>
            </UiRow>
            <UiRow
              v-if="home.toMark"
              :title="t('doula.toMark', { n: home.toMark }, home.toMark)"
              icon="calendar-check"
              tint="lilas"
            >
              <template #action>
                <NuxtLink
                  class="btn line small"
                  to="/doula/agenda"
                >
                  {{ t('doula.mark') }}
                </NuxtLink>
              </template>
            </UiRow>
          </div>
        </section>
        <section aria-labelledby="mothers">
          <h2 id="mothers">
            {{ t('doula.clients.yours') }}
          </h2>
          <p
            v-if="!home.clients.length"
            class="quiet"
          >
            {{ t('doula.clients.none') }}
          </p>
          <div class="rows">
            <UiRow
              v-for="(client, index) in home.clients"
              :key="client.id"
              :title="client.firstName"
              :text="client.isPaused ? t('doula.clients.paused') : client.next ? t('doula.clients.nextOn', { when: when(client.next) }) : client.program"
              :initial="client.firstName"
              :tint="TINTS[index % 6]"
              :to="`/doula/mamans/${client.id}`"
            />
          </div>
          <NuxtLink
            v-if="home.clientCount > home.clients.length"
            class="lien"
            to="/doula/mamans"
          >
            {{ t('doula.clients.seeAll', { n: home.clientCount }) }}
          </NuxtLink>
        </section>
      </div>
    </div>
    <UiSteps class="guide" />
  </SpaceShell>
</template>

<style scoped>
.next { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: .875rem 1.125rem; margin-bottom: 1.5rem; padding: 1.25rem; border-radius: 24px; }
.next .av { width: 3.25rem; height: 3.25rem; font-size: 1.125rem; background: var(--craie); }
.next h2 { overflow-wrap: anywhere; }
.next p::first-letter { text-transform: uppercase; }
.next .btn { grid-column: 1 / -1; }
.quiet { margin: .5rem 0; color: var(--gris); }
.tag { margin-top: .25rem; }
@media (min-width: 48rem) { .next { grid-template-columns: auto minmax(0, 1fr) auto; gap: 1.375rem; padding: 1.5rem 1.875rem; } .next .av { width: 4rem; height: 4rem; } .next .btn { grid-column: auto; } }
.guide { margin: 2.5rem 0 0; }
</style>
