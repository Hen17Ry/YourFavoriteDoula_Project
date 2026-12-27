<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'
import { FORMATS, ROOMS, toMinutes } from '#shared/utils/program'
import type { Format } from '#shared/utils/program'
import { formatDate, formatDay } from '#shared/utils/zones'

type Shown = InternalApi['/api/contents/preview']['get']
/** Un module entier. La mère regarde, écoute ou lit : le choix et tout le texte marchent sans JavaScript. */
const { home, preview = null } = defineProps<{ home: '/espace' | '/doula' | '/admin', /** Un brouillon, montré à la place du module en ligne. */ preview?: Shown['module'] | null }>()
const { t } = useI18n()
const slug = preview?.slug ?? useRoute().params.id as string
const { data, error, refresh } = await useFetch('/api/program/module', { query: { slug }, immediate: preview === null })
const kept = preview ? null : useKept(data, error)
const module = computed(() => preview ?? kept?.value.module ?? null), locked = computed(() => kept?.value.locked ?? null)
const isMother = home === '/espace' && preview === null
const back = `${home}/programme`
useSeoMeta({ title: () => `${module.value?.title ?? locked.value?.title} · ${t('home.title')}`, robots: 'noindex' })

const offered = computed(() => FORMATS.filter(kind => kind === 'text' ? module.value?.parts.length : module.value?.[kind]))
const format = ref<Format>(module.value?.progress.last && offered.value.includes(module.value.progress.last) ? module.value.progress.last : module.value ? offered.value[0] ?? 'text' : 'text')
/** Ouverte au chargement. Ensuite, le navigateur ouvre et ferme lui-même les parties : Vue n'y touche plus. */
const firstPart = module.value?.progress.text ?? 0
let part = firstPart
const getMinutes = (kind: Format) => kind === 'text'
  ? module.value!.parts.reduce((total, { minutes }) => total + minutes, 0)
  : module.value![kind]?.seconds ? toMinutes(module.value![kind]!.seconds!) : 0

const { save, getWaiting } = usePlace(slug as keyof typeof ROOMS, module.value?.reference ?? '', isMother && Boolean(module.value))
const players = useTemplateRef<{ pause: () => void, resumeAt: (position: number) => void }[]>('players')
const isMounted = ref(false)
onMounted(() => {
  isMounted.value = true
  // Une place écrite pendant une coupure est plus récente que celle du serveur
  const text = getWaiting('text')
  if (text !== null && details.value?.[text]) {
    part = text
    details.value[text].open = true
  }
  offered.value.filter(kind => kind !== 'text').forEach((kind, index) => {
    const waiting = getWaiting(kind)
    if (waiting !== null) players.value?.[index]?.resumeAt(waiting)
  })
})
function choose(kind: Format) {
  format.value = kind
  players.value?.forEach(player => player.pause())
  if (kind === 'text') save('text', part)
}
const details = useTemplateRef('details')
/** Appelé par un vrai appui, jamais par l'ouverture faite au chargement. */
function openPart(index: number) {
  part = index
  save('text', index)
}
async function nextPart(index: number) {
  details.value![index]!.open = true
  openPart(index)
  await nextTick()
  const summary = details.value![index]!.querySelector('summary')!
  summary.focus({ preventScroll: true })
  summary.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

const { pending, problem, minutes, send } = useAuthRequest()
const status = ref('')
async function mark(done: boolean) {
  if (!isMother) return
  if (!await send('/api/mother/program/done', { slug, done })) return
  await refresh()
  status.value = t(done ? 'program.markedDone' : 'program.reopened')
}

// Sans réseau, quitter la page perdrait tout : elle reste, avec sa place
const isStuck = ref(false)
onBeforeRouteLeave(() => {
  if (navigator.onLine) return
  isStuck.value = true
  return false
})
const release = () => {
  isStuck.value = false
}
onMounted(() => window.addEventListener('online', release))
onBeforeUnmount(() => window.removeEventListener('online', release))
</script>

<template>
  <SpaceShell
    :home="home"
    night
  >
    <div class="top">
      <NuxtLink
        class="lien"
        :to="back"
      ><span
        class="icon icon-back"
        aria-hidden="true"
      />{{ t('program.backList') }}</NuxtLink>
      <ProgramLightSwitch />
    </div>
    <p
      v-if="isStuck"
      class="notice"
      role="alert"
    >
      {{ t('program.stuck') }}
    </p>
    <article
      v-if="locked"
      class="module"
    >
      <ProgramRoom
        class="picture"
        :slug="(slug as keyof typeof ROOMS)"
        closed
        eager
      />
      <h1>{{ locked.title }}</h1>
      <p class="lead">
        {{ locked.reason === 'soon' ? t('program.locked.soon', { day: formatDay(Date.parse(locked.opensAt!), locked.zone) }) : t(`program.locked.${locked.reason}`) }}
      </p>
      <NuxtLink
        class="btn"
        :to="locked.reason === 'suspended' ? '/espace/achats' : back"
      >{{ t(locked.reason === 'suspended' ? 'mother.see' : 'program.backList') }}</NuxtLink>
    </article>
    <article
      v-else-if="module"
      class="module"
      :style="{ '--teinte': `var(--${ROOMS[module.slug].tint})` }"
    >
      <ProgramRoom
        class="picture"
        :slug="module.slug"
        eager
      />
      <h1>{{ module.title }}</h1>
      <p
        v-if="module.isDraft"
        class="notice"
      >
        {{ t('program.draft') }}
      </p>
      <p class="lead">
        {{ module.summary }}
      </p>

      <div class="reader">
        <fieldset
          v-if="offered.length > 1"
          class="formats"
        >
          <legend>{{ t('program.choose') }}</legend>
          <label
            v-for="kind in offered"
            :key="kind"
          >
            <input
              :id="`format-${kind}`"
              type="radio"
              name="format"
              :value="kind"
              :checked="format === kind"
              @change="choose(kind)"
            >
            <span
              class="icon"
              :class="`icon-${kind}`"
              aria-hidden="true"
            /><span>{{ t(`program.formats.${kind}`) }}</span><small>{{ t('program.minutes', { n: getMinutes(kind) }) }}</small>
          </label>
        </fieldset>
        <template
          v-for="kind in (['video', 'audio'] as const)"
          :key="kind"
        >
          <section
            v-if="module[kind]"
            :class="['panel', `panel-${kind}`, { only: offered.length === 1 }]"
            :aria-label="t(`program.formats.${kind}`)"
          >
            <component
              :is="kind"
              v-if="preview?.files[kind]"
              class="tryout"
              controls
              preload="metadata"
              :src="getPreview(preview.files[kind]!)"
              :aria-label="t(`program.formats.${kind}`)"
            />
            <ProgramPlayer
              v-else
              ref="players"
              :slug="module.slug"
              :kind="kind"
              :number="module.position"
              :start="module.progress[kind]"
              :seconds="module[kind]!.seconds"
              :has-captions="kind === 'video' && module.video!.hasCaptions"
              :reference="module.reference"
              @save="(position, keepalive) => save(kind, position, { keepalive })"
            />
            <details
              v-if="module.transcript.length"
              class="transcript"
            >
              <summary>{{ t(`program.transcript.${kind}`) }}</summary>
              <template
                v-for="(block, index) in module.transcript"
                :key="index"
              >
                <h3 v-if="block.title">
                  {{ block.title }}
                </h3>
                <ProgramText :blocks="block.blocks" />
              </template>
            </details>
          </section>
        </template>
        <section
          v-if="module.parts.length"
          :class="['panel', 'panel-text', { only: offered.length === 1 }]"
          :aria-label="t('program.formats.text')"
        >
          <details
            v-for="(item, index) in module.parts"
            :key="index"
            ref="details"
            class="part"
            name="part"
            :open="index === firstPart"
          >
            <summary @click="($event.currentTarget as HTMLElement).closest('details')!.open || openPart(index)">
              <h2>{{ item.title ?? t('program.part', { n: index + 1 }) }}</h2>
              <small>{{ t('program.minutes', { n: item.minutes }) }}</small>
            </summary>
            <ProgramText :blocks="item.blocks" />
            <button
              v-if="isMounted && index < module.parts.length - 1"
              class="lien next"
              type="button"
              @click="nextPart(index + 1)"
            >
              {{ t('program.nextPart') }}
            </button>
          </details>
        </section>
      </div>

      <section
        v-if="module.action"
        class="action"
      >
        <h2>{{ t('program.action') }}</h2>
        <p>{{ module.action }}</p>
      </section>
      <a
        v-if="module.hasSheet"
        class="lien sheet"
        :href="preview?.files.sheet ? getPreview(preview.files.sheet) : `/api/program/sheet?slug=${module.slug}`"
        download
      ><span
        class="icon icon-sheet"
        aria-hidden="true"
      />{{ t('program.sheet') }}</a>

      <section
        v-if="module.sources.length"
        class="sources"
      >
        <h2>{{ t('program.sources') }}</h2>
        <ul>
          <li
            v-for="source in module.sources"
            :key="source.url"
          >
            <a
              class="lien"
              :href="source.url"
              rel="noopener noreferrer"
            >{{ source.name }}</a>
          </li>
        </ul>
      </section>

      <div
        v-if="home === '/espace'"
        class="finish"
      >
        <p
          class="said"
          role="status"
        >
          {{ status }}
        </p>
        <button
          v-if="!module.progress.isDone"
          class="btn"
          type="button"
          :aria-disabled="pending"
          @click="mark(true)"
        >
          {{ t('program.finish') }}
        </button>
        <template v-else>
          <p class="isDone">
            <span
              class="icon icon-done"
              aria-hidden="true"
            />{{ t('program.isDone') }}
          </p>
          <button
            class="lien"
            type="button"
            :aria-disabled="pending"
            @click="mark(false)"
          >
            {{ t('program.reopen') }}
          </button>
        </template>
        <AccountNotice
          :problem="problem"
          :minutes="minutes"
        />
      </div>

      <footer>
        <p>{{ module.review ? t('program.reviewed', { name: module.review.by, day: formatDate(Date.parse(module.review.on), module.zone) }) : t('program.unreviewed') }}</p>
        <p>
          {{ t('program.doubt') }} <a
            class="lien"
            href="/signes-alerte"
          >{{ t('program.alert') }}</a>
        </p>
        <p>{{ t('program.personal', { reference: module.reference }) }}</p>
      </footer>
    </article>
  </SpaceShell>
</template>

<style scoped>
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem; max-width: 46rem; }
.top .lien { gap: .5rem; }
.module { max-width: 46rem; margin-top: 1rem; }
.picture { --vue: 70%; --haut: -7rem; height: 11rem; margin-inline: -1.25rem; border-bottom: 10px solid var(--rose); }
h1 { margin-top: 1.25rem; font-size: 2rem; }
.sources { margin-top: 2rem; }
.sources h2 { font-size: 1.25rem; }
.tryout { display: block; width: 100%; height: auto; }
.lead { margin-top: .625rem; font-size: 1.25rem; line-height: 1.5; }
.notice { margin-top: 1rem; }
.lead + .btn { margin-top: 1.5rem; }

.reader { margin-top: 1.5rem; }
.formats { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 0; margin: 0; padding: 0; border: 0; }
.formats legend { padding: 0; margin-bottom: .5rem; font-weight: 600; }
.formats input { position: absolute; opacity: 0; pointer-events: none; }
.formats label { position: relative; display: grid; justify-items: center; align-content: center; gap: .125rem; min-height: 5.25rem; padding: .5rem .25rem; font-weight: 600; cursor: pointer; border-top: 6px solid transparent; background: var(--creux); }
.formats small { font-size: 1rem; font-weight: 400; }
.formats label:has(input:checked) { background: var(--teinte); border-top-color: var(--action); }
.formats label:has(input:focus-visible) { outline: 3px solid var(--encre); outline-offset: 3px; z-index: 1; }
.panel { display: none; }
.only, .reader:has(#format-video:checked) .panel-video, .reader:has(#format-audio:checked) .panel-audio, .reader:has(#format-text:checked) .panel-text { display: block; }
.panel-text { border-top: 10px solid var(--teinte); }

summary { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 4rem; padding: .75rem 0; font-weight: 600; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary::after { content: ''; flex: none; width: .625rem; height: .625rem; margin-right: .25rem; border: solid currentColor; border-width: 0 3px 3px 0; rotate: 45deg; translate: 0 -.125rem; }
details[open] > summary::after { rotate: 225deg; translate: 0 .125rem; }
summary h2 { font-size: 1.375rem; line-height: 1.2; }
summary small { flex: none; margin-left: auto; font-size: 1rem; font-weight: 400; }
.part { scroll-margin-top: 1rem; }
.part + .part, .transcript { border-top: 2px solid var(--rose-clair); }
.part { padding-bottom: .25rem; }
.part[open], .transcript[open] { padding-bottom: 1.5rem; }
.next { margin-top: 1rem; }
h3 { margin: 1rem 0 .5rem; font-weight: 600; }
button.lien { font: inherit; font-weight: 600; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }

.action { margin: 2rem -1.25rem 0; padding: 1.5rem 1.25rem; background: var(--teinte); }
.action h2 { font-size: 1.375rem; }
.action p { margin-top: .5rem; font-size: 1.25rem; line-height: 1.5; }
.sheet { gap: .625rem; min-height: 3.5rem; margin-top: 1rem; }
.finish { margin-top: 1.5rem; }
.finish .btn { width: 100%; max-width: 24rem; }
.said:not(:empty) { margin-bottom: .75rem; font-weight: 600; }
.isDone { display: flex; gap: .5rem; align-items: center; font-weight: 600; }
footer { margin-top: 2rem; padding-top: 1rem; border-top: 2px solid var(--rose-clair); }
footer p + p { margin-top: .5rem; }
@media (min-width: 48rem) {
  .picture { height: 16rem; margin-inline: 0; --vue: 60%; --haut: -8rem; }
  h1 { font-size: 2.75rem; }
  .action { margin-inline: 0; padding: 2rem; }
}
</style>
