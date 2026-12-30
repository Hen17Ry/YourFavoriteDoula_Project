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
// Les autres étapes, à côté sur grand écran. Leur absence ne bloque rien.
const { data: steps } = preview ? { data: ref(null) } : await useFetch('/api/program', { key: 'steps' })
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
    :night="home === '/espace'"
  >
    <NuxtLink
      class="back"
      :to="back"
    ><span
      class="icon icon-back"
      aria-hidden="true"
    />{{ t('program.backList') }}</NuxtLink>
    <p
      v-if="isStuck"
      class="notice"
      role="alert"
    >
      {{ t('program.stuck') }}
    </p>
    <div :class="{ split: steps?.modules.length }">
      <ProgramSteps
        v-if="steps?.modules.length"
        class="aside"
        :modules="steps.modules"
        :zone="steps.zone"
        :current="slug"
        :base="back"
      />
      <article
        v-if="locked"
        class="module"
      >
        <ProgramScene
          :slug="(slug as keyof typeof ROOMS)"
          closed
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
    </div>
  </SpaceShell>
</template>

<style scoped>
.back { display: inline-flex; align-items: center; gap: .5rem; margin-bottom: .75rem; color: var(--gris); font-weight: 500; text-decoration: none; }
.back:hover { color: var(--encre); text-decoration: underline; text-underline-offset: 3px; }
.back .icon { width: 1.125rem; height: 1.125rem; }
.aside { display: none; }
.module { max-width: 46rem; }
.module > .scene { margin-bottom: 1.25rem; }
h1 { font-size: 1.625rem; }
.lead { margin-top: .5rem; font-size: 1.125rem; }
.notice { margin-top: 1rem; }
.lead + .btn { margin-top: 1.25rem; }
.sources { margin-top: 2rem; }
.tryout { display: block; width: 100%; height: auto; border-radius: 20px; }

/* Trois façons de suivre l'étape : un seul choix à la fois */
.reader { margin-top: 1.375rem; }
.formats { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: .25rem; margin: 0 0 1.25rem; padding: .25rem; border: 0; border-radius: 16px; background: var(--voile); }
.formats legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.formats input { position: absolute; opacity: 0; pointer-events: none; }
.formats label { position: relative; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 .5rem; min-height: 3rem; padding: .375rem .25rem; border-radius: 13px; font-weight: 500; line-height: 1.25; color: var(--gris); cursor: pointer; }
.formats small { font-size: .8125rem; font-weight: 400; }
.formats .icon { width: 1.25rem; height: 1.25rem; }
.formats label:hover { color: var(--encre); }
.formats label:has(input:checked) { background: var(--teinte); color: var(--encre); font-weight: 600; }
.formats label:has(input:focus-visible) { outline: 3px solid var(--encre); outline-offset: 2px; z-index: 1; }
.panel { display: none; padding: 0; background: none; border-radius: 0; }
.only, .reader:has(#format-video:checked) .panel-video, .reader:has(#format-audio:checked) .panel-audio, .reader:has(#format-text:checked) .panel-text { display: block; }

summary { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 3.75rem; padding: .625rem 0; font-weight: 600; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary::after { content: ''; flex: none; width: .5rem; height: .5rem; margin-right: .25rem; border: solid currentColor; border-width: 0 2px 2px 0; rotate: 45deg; translate: 0 -.125rem; }
details[open] > summary::after { rotate: 225deg; translate: 0 .125rem; }
summary h2 { font-size: 1.1875rem; }
summary:hover h2 { text-decoration: underline; text-underline-offset: 3px; }
summary small { flex: none; margin-left: auto; font-size: .875rem; font-weight: 400; color: var(--gris); }
.part { scroll-margin-top: 1rem; }
.part + .part, .transcript { border-top: 1px solid var(--trait); }
.part[open], .transcript[open] { padding-bottom: 1.5rem; }
.next { margin-top: 1rem; }
h3 { margin: 1rem 0 .5rem; }

.action { margin-top: 2rem; padding: 1.375rem 1.5rem; background: var(--teinte); border-radius: 20px; }
.action p { margin-top: .375rem; font-size: 1.125rem; }
.sheet { gap: .625rem; min-height: 3rem; margin-top: 1rem; }
.finish { margin-top: 1.5rem; }
@media (max-width: 47.99rem) { .finish .btn { width: 100%; } }
.said:not(:empty) { margin-bottom: .75rem; font-weight: 600; }
.isDone { display: flex; gap: .5rem; align-items: center; font-weight: 600; }
footer { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid var(--trait); font-size: .9375rem; color: var(--gris); }
footer p + p { margin-top: .375rem; }
@media (min-width: 64rem) { .aside { display: block; } h1 { font-size: 1.75rem; } }
</style>
