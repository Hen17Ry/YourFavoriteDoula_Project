<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import type { Body } from '#shared/utils/content-fields'
import { ALWAYS_ONLINE, getFields } from '#shared/utils/content-fields'

/** L'éditeur d'un contenu, le même pour l'administrateur et pour le profil d'une doula. À gauche, le plan s'il y en a un ; à droite, ce qui manque. */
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

/** Ce qui doit être vrai avant la mise en ligne, dans l'ordre. */
const checks = computed(() => {
  const { problems, drafts } = content.value
  const reviewed = stage.value === 'APPROVED' || stage.value === 'ONLINE'
  return [
    { key: 'filled', ok: !problems.length, names: problems },
    { key: 'noDraft', ok: !drafts.length, names: drafts },
    { key: isTeam ? 'checked' : content.value.domain === 'LEGAL' ? 'reviewedLegal' : 'reviewed', ok: reviewed, names: [] },
    { key: 'online', ok: stage.value === 'ONLINE', names: [] },
  ] as const
})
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
  <div
    class="desk"
    :class="{ planned: $slots.plan }"
  >
    <div class="head">
      <UiTop
        :title="isAdmin ? content.name : text.profile.title"
        :text="isAdmin ? null : text.profile.lead"
        :back="isAdmin ? { to: `/admin/contenus${content.kind === 'MODULE' ? '' : `?sorte=${content.kind === 'LISTENING' ? 'ALERT' : content.kind}`}`, label: text.back } : undefined"
      >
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
        </div>
        <template #action>
          <button
            v-if="content.kind !== 'FIXED'"
            class="btn line"
            type="button"
            @click="openPreview"
          >
            <span
              class="icon icon-eye"
              aria-hidden="true"
            />{{ content.kind === 'MODULE' ? text.previewModule : text.preview }}
          </button>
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
        </template>
      </UiTop>
      <p
        ref="statusBox"
        class="said"
        role="status"
        tabindex="-1"
      >
        {{ status }}
      </p>
      <ContentNotice
        :problem="problem"
        :minutes="minutes"
      />
    </div>
    <div
      v-if="$slots.plan"
      class="plan"
    >
      <slot name="plan" />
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
      <ul
        v-if="content.kind !== 'FIXED'"
        class="checks"
      >
        <li
          v-for="item in checks"
          :key="item.key"
          :class="{ ok: item.ok }"
        >
          <span
            class="icon"
            :class="item.ok ? 'icon-check' : 'icon-circle'"
            aria-hidden="true"
          />
          <div>
            <span class="cache">{{ item.ok ? text.checks.ok : text.checks.left }}</span>{{ text.checks[item.key] }}
            <ul v-if="item.names.length">
              <li
                v-for="name in item.names"
                :key="name"
              >
                <a
                  class="lien"
                  :href="`#champ-${name}`"
                >{{ labelOf(name) }}</a>
              </li>
            </ul>
          </div>
        </li>
      </ul>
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
            class="btn danger"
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
.desk { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.5rem; }
.head { min-width: 0; }
.head :deep(.top) { margin-bottom: 0; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .875rem; margin-top: .5rem; color: var(--gris); }
.tag { background: var(--trait); }
.TO_REVIEW { background: var(--brume); }
.CHANGES { background: var(--abricot); }
.APPROVED, .ONLINE { background: var(--sauge); }
.saved:is(.offline, .invalid, .session, .conflict) { display: block; padding: .25rem .75rem; color: var(--encre); background: var(--abricot); border-radius: 10px; font-weight: 500; }
section.conflict { display: grid; gap: 1rem; padding: 1.25rem; background: var(--beurre); border-radius: 13px; }
.choices { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.75rem; }
.sheet { min-width: 0; }
.sheet > .one + .one { border-top: 1px solid var(--trait); }
.sheet > .one:first-child { padding-top: 0; }
.readonly { padding-bottom: 1rem; font-weight: 500; }
.comments { margin-top: .75rem; }
.comments li { padding: .75rem 1rem; background: var(--abricot); border-radius: 12px; }
.comments li + li { margin-top: .5rem; }
.comments .closed { background: var(--sauge); }
aside { display: grid; align-content: start; justify-items: start; gap: .875rem; min-width: 0; padding-top: 1.5rem; border-top: 1px solid var(--trait); }
aside h2 { font-size: 1.125rem; }
.said:not(:empty) { width: fit-content; margin-top: .75rem; padding: .375rem .75rem; background: var(--sauge); border-radius: 10px; font-weight: 500; }
.said:focus { outline: none; }
.checks { width: 100%; }
.facade .checks li { max-width: none; }
.checks > li { display: grid; grid-template-columns: 1.25rem minmax(0, 1fr); gap: .625rem; padding: .625rem 0; }
.checks > li + li { border-top: 1px solid var(--trait); }
.checks > li:not(.ok) { font-weight: 500; }
.checks > .ok { color: var(--gris); }
.checks .icon { width: 1.25rem; height: 1.25rem; margin-top: .1875rem; }
.review q { display: block; margin-top: .25rem; font-weight: 600; }
.small { font-size: .875rem; color: var(--gris); }
aside .field, .sure { display: grid; justify-items: start; gap: .5rem; width: 100%; }
.history { width: 100%; }
@media (min-width: 64rem) {
  .desk { grid-template-columns: minmax(0, 1fr) 17rem; column-gap: 2.5rem; align-items: start; }
  .head, .plan, section.conflict { grid-column: 1 / -1; }
  /* Ce qui manque reste sous les yeux pendant l'écriture */
  aside { position: sticky; top: 1.5rem; max-height: calc(100dvh - 3rem); padding: 0 0 0 1.75rem; overflow: auto; border-top: 0; border-left: 1px solid var(--trait); }
}
@media (min-width: 64rem) and (max-width: 87.49rem) { .plan { min-width: 0; } .plan :deep(.side) { display: flex; overflow-x: auto; } .plan :deep(.side a) { max-width: 15rem; } .plan :deep(.name) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
@media (min-width: 87.5rem) {
  .planned { grid-template-columns: 15rem minmax(0, 1fr) 17rem; }
  /* Chacun sa place : l'encadré « Noor vient de modifier ce texte » pousse les trois colonnes vers le bas, sans les mélanger */
  .planned .head { grid-row: 1; }
  .planned section.conflict { grid-row: 2; }
  .planned > :is(.plan, .sheet, aside) { grid-row: 3; }
  .planned .sheet { grid-column: 2; }
  .planned aside { grid-column: 3; }
  .planned .plan { grid-column: 1; position: sticky; top: 1.5rem; max-height: calc(100dvh - 3rem); overflow: auto; }
}
</style>
