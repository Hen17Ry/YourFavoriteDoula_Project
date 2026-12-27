<script setup lang="ts">
import contents from '~~/i18n/pages/contenus.fr.json'
import text from '~~/i18n/pages/editeur.fr.json'
import type { Body } from '#shared/utils/content-fields'
import { ALWAYS_ONLINE, getFields } from '#shared/utils/content-fields'

/** L'éditeur d'un contenu, le même pour l'administrateur et pour le profil d'une doula. */
const { id, home, preview } = defineProps<{ id: string, home: '/admin' | '/doula', preview: string }>()
const { localeProperties } = useI18n()
const { data, error, refresh } = await useFetch('/api/contents/detail', { key: `contenu-${id}`, query: { id } })
const content = useKept(data, error)
const fields = getFields(content.value.kind, content.value.key)
const isAdmin = home === '/admin', isTeam = content.value.kind === 'PROFILE'
const body = reactive(JSON.parse(JSON.stringify(content.value.body)) as Body)
const files = ref<KnownFile[]>(content.value.files)
provide(editorKey, { id, files })

const { state, field: badField, at, conflict, save, settle, replace, hasLeft } = useAutosave(id, body, content.value.revision, (saved) => {
  content.value = { ...content.value, state: saved.state as 'DRAFT', problems: saved.problems, drafts: saved.drafts, online: content.value.online && { ...content.value.online, isCurrent: saved.state === 'APPROVED' } }
})
const day = (date: string | Date) => new Intl.DateTimeFormat(localeProperties.value.language, { dateStyle: 'long' }).format(new Date(date))
const time = (date: Date) => new Intl.DateTimeFormat(localeProperties.value.language, { timeStyle: 'medium' }).format(date)
const labelOf = (name: string) => getFieldWords(name).label
const savedText = computed(() => text.saved[state.value].replace('{time}', at.value ? time(at.value) : '').replace('{field}', labelOf(badField.value)))
const isOnline = computed(() => Boolean(content.value.online?.isCurrent && content.value.state === 'APPROVED'))
const stage = computed(() => isOnline.value ? 'ONLINE' : content.value.state)

const problemOf = (name: string) => content.value.problems.includes(name) ? text.fields.missing : content.value.drafts.includes(name) ? text.fields.draft : ''
const step = computed(() => {
  if (stage.value === 'ONLINE') return text.steps.ONLINE.replace('{date}', day(content.value.online!.at))
  if (isTeam && stage.value === 'TO_REVIEW') return text.steps.TO_REVIEW_TEAM
  if (isTeam && stage.value === 'DRAFT') return text.steps.DRAFT_TEAM
  return text.steps[stage.value]
})
const canSubmit = computed(() => content.value.canWrite && (stage.value === 'DRAFT' || stage.value === 'CHANGES'))
const canPublish = computed(() => isAdmin && content.value.kind !== 'FIXED' && (isTeam ? !isOnline.value && (stage.value === 'TO_REVIEW' || stage.value === 'APPROVED') : stage.value === 'APPROVED'))
const canRetire = computed(() => isAdmin && content.value.online !== null && !ALWAYS_ONLINE.includes(content.value.kind))

// Une action sensible redemande le code, puis repart toute seule
const check = useTemplateRef('check')
const { pending, problem, minutes, send } = useAuthRequest(() => check.value!.ask())
const status = ref(''), asking = ref<'unpublish' | 'remove' | null>(null)
const statusBox = useTemplateRef('statusBox')
/** Relit l'état. Le texte à l'écran ne change que s'il est déjà enregistré. */
async function reload(message = '') {
  await refresh()
  if (!hasLeft()) await replace(content.value.body, content.value.revision)
  files.value = content.value.files
  asking.value = null
  status.value = message
  if (message) await nextTick(() => statusBox.value?.focus())
}
async function act(url: string, message: string, extra: { versionId?: string | null } = {}) {
  status.value = ''
  await save()
  if (hasLeft()) return
  if (await send(url, { id, ...extra })) return reload(message)
  if (problem.value === 'incomplete' || problem.value === 'draft') await refresh()
}
async function erase() {
  if (await send('/api/admin/articles/remove', { id })) await navigateTo('/admin/contenus?efface=1')
}
async function resolve(comment: string, done: boolean) {
  if (await send('/api/contents/resolve', { id: comment, done })) await reload()
}

// Une doula à vérifier : justificatif vu, ou correction demandée
const seen = ref(content.value.trainingSeen), note = ref('')
async function markSeen(value: boolean) {
  seen.value = value
  if (await send('/api/admin/contents/training', { id, version: content.value.submittedId, seen: value })) await refresh()
  else seen.value = !value
}
async function giveBack() {
  if (!await send('/api/admin/contents/return', { id, note: note.value })) return
  note.value = ''
  await reload(text.check.sent)
}

const hasHistory = ref(false)
/** Une petite fenêtre, large comme un téléphone. Elle suit chaque enregistrement. */
async function openPreview() {
  const page = window.open('', 'apercu', 'popup,width=400,height=820')
  await save()
  if (page) page.location.href = preview
  else await navigateTo(preview)
}
let channel: BroadcastChannel | undefined
onMounted(() => channel = new BroadcastChannel('apercu'))
onBeforeUnmount(() => channel?.close())
watch(at, () => channel?.postMessage(id))
onBeforeRouteLeave(async () => {
  await save()
  return !hasLeft() || window.confirm(text.leave)
})
</script>

<template>
  <div class="desk">
    <div class="top">
      <NuxtLink
        v-if="isAdmin"
        class="lien"
        to="/admin/contenus"
      ><span
        class="icon icon-back"
        aria-hidden="true"
      />{{ text.back }}</NuxtLink>
      <h1>{{ isAdmin ? content.name : text.profile.title }}</h1>
      <p>{{ isAdmin ? contents.kindTexts[content.kind === 'LISTENING' ? 'ALERT' : content.kind] : text.profile.lead }}</p>
      <div class="bar">
        <span
          class="tag"
          :class="stage"
        >{{ text.states[stage] }}</span>
        <p
          v-if="content.canWrite"
          class="saved"
          :class="state"
          role="status"
        >
          {{ savedText }}
        </p>
        <button
          v-if="content.kind !== 'FIXED'"
          class="lien"
          type="button"
          :title="text.previewHelp"
          @click="openPreview"
        >
          <span
            class="icon icon-eye"
            aria-hidden="true"
          />{{ text.preview }}
        </button>
      </div>
    </div>

    <section
      v-if="conflict"
      class="conflict"
      role="alert"
    >
      <h2>{{ text.conflict.title.replace('{name}', conflict.by ?? text.conflict.someone) }}</h2>
      <p>{{ text.conflict.text }}</p>
      <ContentDiff
        :fields="fields"
        :before="conflict.draft"
        :after="body"
      />
      <p>{{ text.conflict.help }}</p>
      <div class="choices">
        <button
          class="btn"
          type="button"
          @click="settle('mine')"
        >
          {{ text.conflict.mine }}
        </button>
        <button
          class="lien"
          type="button"
          @click="settle('theirs')"
        >
          {{ text.conflict.theirs }}
        </button>
      </div>
    </section>

    <div class="sheet">
      <template v-if="content.canWrite">
        <ContentField
          v-for="field in fields"
          :key="field.name"
          v-model="body[field.name]"
          :field="field"
          :problem="problemOf(field.name)"
        >
          <ul
            v-if="content.comments.some(comment => comment.field === field.name)"
            class="comments"
          >
            <li
              v-for="comment in content.comments.filter(item => item.field === field.name)"
              :key="comment.id"
              :class="{ closed: comment.isDone }"
            >
              <p v-if="comment.quote">
                {{ text.comments.passage.replace('{quote}', comment.quote) }}
              </p>
              <p><strong v-if="comment.isDone">{{ text.comments.isDone }}. </strong>{{ comment.text }}</p>
              <button
                class="lien"
                type="button"
                @click="resolve(comment.id, !comment.isDone)"
              >
                {{ comment.isDone ? text.comments.reopen : text.comments.done }}
              </button>
            </li>
          </ul>
        </ContentField>
      </template>
      <template v-else>
        <p class="readonly">
          {{ content.kind === 'FIXED' ? text.readOnly.FIXED : text.readOnly.PROFILE }}
        </p>
        <ContentReading
          :fields="fields"
          :body="content.body"
        />
      </template>
    </div>

    <aside>
      <h2>{{ text.steps.title }}</h2>
      <p
        ref="statusBox"
        class="said"
        role="status"
        tabindex="-1"
      >
        {{ status }}
      </p>
      <p v-if="stage !== 'DRAFT' || !content.online">
        {{ step }}
      </p>
      <p v-else>
        {{ text.steps.DRAFT_ONLINE }}
      </p>
      <p
        v-if="content.review"
        class="review"
      >
        {{ (content.review.decision === 'APPROVED' ? text.steps.approvedBy : text.steps.refusedBy).replace('{name}', content.review.name).replace('{title}', content.review.title).replace('{date}', day(content.review.at)) }}
        <q v-if="content.review.note">{{ content.review.note }}</q>
      </p>
      <template v-if="canSubmit">
        <template
          v-for="[names, title] in ([[content.problems, text.steps.missing], [content.drafts, text.steps.drafts]] as const)"
          :key="title"
        >
          <template v-if="names.length">
            <p>{{ title }}</p>
            <ul class="left">
              <li
                v-for="name in names"
                :key="name"
              >
                <a
                  class="lien"
                  :href="`#champ-${name}`"
                >{{ labelOf(name) }}</a>
              </li>
            </ul>
          </template>
        </template>
      </template>
      <ContentNotice
        :problem="problem"
        :minutes="minutes"
      />

      <template v-if="isAdmin && isTeam && content.submittedId">
        <label class="check"><input
          type="checkbox"
          :checked="seen"
          @change="markSeen(($event.target as HTMLInputElement).checked)"
        > <span>{{ text.check.seen }}</span></label>
        <p class="small">
          {{ text.check.seenHelp }}
        </p>
        <p
          v-if="!content.photoAgreed"
          class="notice"
        >
          {{ text.check.noPhoto }}
        </p>
      </template>
      <button
        v-if="canSubmit"
        class="btn"
        type="button"
        :aria-disabled="pending"
        @click="act('/api/contents/submit', text.steps.submitted)"
      >
        {{ isTeam ? text.steps.submitTeam : text.steps.submit }}
      </button>
      <button
        v-if="canPublish"
        class="btn"
        type="button"
        :aria-disabled="pending"
        @click="act('/api/admin/contents/publish', text.steps.published, { versionId: content.submittedId })"
      >
        {{ isTeam ? text.check.publish : text.steps.publish }}
      </button>
      <form
        v-if="isAdmin && isTeam && stage === 'TO_REVIEW'"
        class="field"
        @submit.prevent="giveBack"
      >
        <label for="note">{{ text.check.note }}</label>
        <textarea
          id="note"
          v-model="note"
          maxlength="2000"
          minlength="2"
          required
        />
        <button
          class="lien"
          :aria-disabled="pending"
        >
          {{ text.check.send }}
        </button>
      </form>
      <button
        v-if="isAdmin && !isTeam && isOnline && content.kind !== 'FIXED'"
        class="lien"
        type="button"
        :aria-disabled="pending"
        @click="act('/api/admin/contents/ask-again', text.steps.asked)"
      >
        {{ text.steps.again }}
      </button>

      <template v-if="canRetire || (isAdmin && content.kind === 'ARTICLE' && !content.wasOnline)">
        <button
          v-if="!asking"
          class="lien"
          type="button"
          @click="asking = canRetire ? 'unpublish' : 'remove'"
        >
          {{ canRetire ? text.steps.unpublish : text.steps.remove }}
        </button>
        <div
          v-else
          class="sure"
        >
          <p>{{ asking === 'remove' ? text.steps.removeSure : text.steps.unpublishSure }}</p>
          <button
            class="btn"
            type="button"
            :aria-disabled="pending"
            @click="asking === 'remove' ? erase() : act('/api/admin/contents/unpublish', text.steps.unpublished)"
          >
            {{ text.steps.yes }}
          </button>
          <button
            class="lien"
            type="button"
            @click="asking = null"
          >
            {{ text.steps.no }}
          </button>
        </div>
      </template>

      <template v-if="content.kind !== 'FIXED'">
        <button
          class="lien"
          type="button"
          :aria-expanded="hasHistory"
          @click="hasHistory = !hasHistory"
        >
          {{ hasHistory ? text.history.close : text.history.open }}
        </button>
        <Suspense v-if="hasHistory">
          <ContentHistory
            :id="id"
            :fields="fields"
            :body="body"
            :writable="content.canWrite"
            @restored="number => reload(text.history.restored.replace('{n}', String(number)))"
          />
        </Suspense>
      </template>
    </aside>
    <AccountIdentity ref="check" />
  </div>
</template>

<style scoped>
.desk { display: grid; gap: 1.5rem; }
h1 { font-size: 2rem; }
.top > .lien { gap: .5rem; }
.top > p { margin-top: .375rem; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem 1.25rem; margin-top: .75rem; }
.bar .lien { gap: .5rem; }
.tag { padding: .125rem .75rem; font-weight: 600; background: var(--beurre); }
.TO_REVIEW { background: var(--brume); }
.CHANGES { background: var(--abricot); }
.APPROVED, .ONLINE { background: var(--sauge); }
.saved:is(.offline, .invalid, .session, .conflict) { padding: .125rem .75rem; background: var(--abricot); font-weight: 600; }
.saved.conflict { display: block; }
section.conflict { display: grid; gap: 1rem; padding: 1.5rem 1.25rem; background: var(--beurre); border-left: 6px solid var(--action); }
section.conflict h2 { font-size: 1.5rem; }
.choices { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.75rem; }
.sheet { min-width: 0; margin-inline: -1.25rem; padding: 0 1.25rem 1rem; background: linear-gradient(var(--aube), var(--craie) 12rem); border-bottom: 12px solid var(--rose); }
.sheet > .one + .one { border-top: 2px solid var(--rose-clair); }
.readonly { padding: 1.25rem 0 0; font-weight: 600; }
.comments { margin-top: .75rem; }
.comments li { padding: .75rem 1rem; background: var(--abricot); border-left: 4px solid var(--action); }
.comments li + li { margin-top: .5rem; }
.comments .closed { background: var(--sauge); }
aside { display: grid; align-content: start; justify-items: start; gap: .875rem; padding: 1.25rem; margin-inline: -1.25rem; background: var(--rose-peche); }
aside h2 { font-size: 1.5rem; }
.said { padding: .25rem .625rem; background: var(--sauge); font-weight: 600; }
.said:empty { display: none; }
.said:focus { outline: none; }
.left li { padding-left: .5rem; border-left: 4px solid var(--rose); }
.review q { display: block; margin-top: .25rem; font-weight: 600; }
.small { font-size: 1rem; }
aside .field, .sure { display: grid; justify-items: start; gap: .5rem; width: 100%; }
.history { width: 100%; }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .sheet { margin-inline: 0; padding-inline: 2rem; } aside { margin-inline: 0; padding: 1.75rem; } }
@media (min-width: 75rem) {
  .desk { grid-template-columns: minmax(0, 1fr) 24rem; column-gap: 2.5rem; align-items: start; }
  .top, section.conflict { grid-column: 1 / -1; }
  /* La suite reste sous les yeux pendant l'écriture */
  aside { position: sticky; top: 1.5rem; max-height: calc(100dvh - 3rem); overflow: auto; }
}
</style>
