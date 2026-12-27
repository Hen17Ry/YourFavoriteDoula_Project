<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import { getFields } from '#shared/utils/content-fields'

/** Relire un texte : le lire, voir ce qui a changé, commenter un passage, puis décider. Rien ne s'y modifie. */
definePageMeta({ access: 'reviewer' })
const words = text.review
const { t, localeProperties } = useI18n()
const id = useRoute().params.id as string
const { data, error, refresh } = await useFetch('/api/reviewer/content', { query: { id } })
const review = useKept(data, error)
useSeoMeta({ title: () => `${review.value.name} · ${t('home.title')}`, robots: 'noindex' })
const fields = getFields(review.value.kind, review.value.key)
const check = useTemplateRef('check')
const { pending, problem, minutes, send } = useAuthRequest(() => check.value!.ask())
const status = ref(''), hasDiff = ref(false)
const day = (date: string) => formatLongDay(date, localeProperties.value.language)

/** Le dernier passage sélectionné, avec son champ : appuyer sur « Commenter » efface parfois la sélection. */
const picked = { field: '', quote: '' }
function notePassage() {
  const selection = document.getSelection(), quote = selection?.toString().replace(/\s+/g, ' ').trim() ?? ''
  if (!quote) return
  const parent = selection!.anchorNode?.parentElement?.closest<HTMLElement>('[data-field]'), end = selection!.focusNode?.parentElement?.closest<HTMLElement>('[data-field]')
  picked.field = parent && parent === end ? parent.dataset.field! : ''
  picked.quote = picked.field ? quote.slice(0, 600) : ''
}
onMounted(() => document.addEventListener('selectionchange', notePassage))
onBeforeUnmount(() => document.removeEventListener('selectionchange', notePassage))

const writing = ref(''), quote = ref(''), remark = ref('')
const area = useTemplateRef<HTMLTextAreaElement[]>('area')
async function comment(field: string) {
  writing.value = field
  quote.value = picked.field === field ? picked.quote : ''
  remark.value = ''
  await nextTick()
  document.querySelector<HTMLTextAreaElement>('#remark')?.focus()
}
async function addComment() {
  if (remark.value.trim().length < 2) return
  if (!await send('/api/reviewer/comments', { id, versionId: review.value.version.id, field: writing.value, quote: quote.value, text: remark.value })) return
  writing.value = ''
  await refresh()
  status.value = words.commentAdded
}
async function removeComment(comment: string) {
  if (await send('/api/reviewer/comments/remove', { id: comment })) await refresh()
}

const decision = ref<'APPROVED' | 'CHANGES' | ''>(''), note = ref(''), isWrong = ref(false)
const done = useTemplateRef('done')
async function decide() {
  isWrong.value = !decision.value
  if (isWrong.value) return
  if (!await send('/api/reviewer/decide', { id, versionId: review.value.version.id, decision: decision.value, note: note.value.trim() })) return
  await refresh()
  status.value = words.sent
  await nextTick()
  done.value?.focus()
}
async function openPreview() {
  if (!window.open(`/relecture/${id}/apercu`, 'apercu', 'popup,width=400,height=820')) await navigateTo(`/relecture/${id}/apercu`)
}
</script>

<template>
  <SpaceShell home="/relecture">
    <div class="desk">
      <div class="top">
        <NuxtLink
          class="lien"
          to="/relecture"
        ><span
          class="icon icon-back"
          aria-hidden="true"
        />{{ words.back }}</NuxtLink>
        <h1>{{ review.name }}</h1>
        <p>{{ words.version.replace('{n}', String(review.version.number)) }}</p>
        <p class="bar">
          <button
            v-if="review.kind !== 'FIXED'"
            class="lien"
            type="button"
            @click="openPreview"
          >
            <span
              class="icon icon-eye"
              aria-hidden="true"
            />{{ text.preview }}
          </button>
          <button
            v-if="review.online"
            class="lien"
            type="button"
            :aria-pressed="hasDiff"
            @click="hasDiff = !hasDiff"
          >
            {{ hasDiff ? words.seeText : words.seeChanges }}
          </button>
        </p>
      </div>
      <div class="sheet">
        <template v-if="hasDiff && review.online">
          <p>{{ words.changesHelp.replace('{n}', String(review.online.number)) }}</p>
          <ContentDiff
            :fields="fields"
            :before="review.online.body"
            :after="review.version.body"
          />
        </template>
        <ContentReading
          v-else
          :fields="fields"
          :body="review.version.body"
        >
          <template #default="{ field }">
            <ul
              v-if="review.comments.some(item => item.field === field.name)"
              class="comments"
            >
              <li
                v-for="item in review.comments.filter(line => line.field === field.name)"
                :key="item.id"
              >
                <p v-if="item.quote">
                  {{ text.comments.passage.replace('{quote}', item.quote) }}
                </p>
                <p><strong v-if="item.isDone">{{ text.comments.isDone }}. </strong>{{ item.text }}</p>
                <button
                  v-if="item.isMine && review.state === 'TO_REVIEW'"
                  class="lien"
                  type="button"
                  @click="removeComment(item.id)"
                >
                  {{ words.commentRemove }}
                </button>
              </li>
            </ul>
            <template v-if="review.state === 'TO_REVIEW'">
              <form
                v-if="writing === field.name"
                class="field"
                @submit.prevent="addComment"
              >
                <p v-if="quote">
                  {{ text.comments.passage.replace('{quote}', quote) }}
                </p>
                <label for="remark">{{ words.commentText }}</label>
                <textarea
                  id="remark"
                  ref="area"
                  v-model="remark"
                  maxlength="2000"
                  rows="3"
                />
                <ContentNotice
                  :problem="problem"
                  :minutes="minutes"
                />
                <AccountActions
                  :label="words.commentSend"
                  :pending="pending"
                  @cancel="writing = ''"
                />
              </form>
              <button
                v-else
                class="lien"
                type="button"
                :aria-label="words.commentOn.replace('{field}', getFieldWords(field.name).label)"
                @click="comment(field.name)"
              >
                {{ words.comment }}
              </button>
            </template>
          </template>
        </ContentReading>
      </div>
      <aside>
        <h2>{{ words.decide }}</h2>
        <p
          ref="done"
          class="said"
          role="status"
          tabindex="-1"
        >
          {{ status }}
        </p>
        <p v-if="review.isAuthor">
          {{ text.problems.author }}
        </p>
        <template v-else-if="!review.canDecide">
          <p>{{ words.closed }}</p>
        </template>
        <p
          v-else-if="!review.hasName"
          class="notice"
        >
          {{ words.name.ask }} <NuxtLink
            class="lien"
            to="/relecture/compte?ouvrir=nom"
          >{{ words.name.link }}</NuxtLink>
        </p>
        <form
          v-else
          novalidate
          @submit.prevent="decide"
        >
          <p>{{ words.commentHelp }}</p>
          <fieldset aria-describedby="decision-error">
            <legend class="cache">
              {{ words.decide }}
            </legend>
            <label class="check"><input
              v-model="decision"
              type="radio"
              name="decision"
              value="APPROVED"
            > <span>{{ words.approve }}</span></label>
            <label class="check"><input
              v-model="decision"
              type="radio"
              name="decision"
              value="CHANGES"
            > <span>{{ words.change }}</span></label>
          </fieldset>
          <p v-if="decision === 'APPROVED'">
            {{ words.approveHelp }}
          </p>
          <div class="field">
            <label for="note">{{ words.note }}</label><textarea
              id="note"
              v-model="note"
              maxlength="2000"
              rows="3"
            />
          </div>
          <p
            id="decision-error"
            class="wrong"
            role="alert"
          >
            {{ isWrong ? words.pick : '' }}
          </p>
          <ContentNotice
            v-if="!writing"
            :problem="problem"
            :minutes="minutes"
          />
          <button
            class="btn"
            :aria-disabled="pending"
          >
            {{ words.send }}
          </button>
        </form>
        <ul v-if="review.reviews.length">
          <li
            v-for="item in review.reviews"
            :key="item.at"
          >
            {{ (item.decision === 'APPROVED' ? text.steps.approvedBy : text.steps.refusedBy).replace('{name}', item.name).replace('{title}', item.title).replace('{date}', day(item.at)) }} {{ item.note }}
          </li>
        </ul>
      </aside>
      <AccountIdentity ref="check" />
    </div>
  </SpaceShell>
</template>

<style scoped>
.desk { display: grid; gap: 1.5rem; }
h1 { font-size: 2rem; }
.top .lien { gap: .5rem; }
.bar { display: flex; flex-wrap: wrap; gap: 0 1.5rem; max-width: none; margin-top: .25rem; }
.sheet { min-width: 0; margin-inline: -1.25rem; padding: .5rem 1.25rem 1.5rem; background: linear-gradient(var(--aube), var(--craie) 12rem); border-bottom: 12px solid var(--rose); }
.comments { margin-top: .75rem; }
.comments li { padding: .75rem 1rem; background: var(--abricot); border-left: 4px solid var(--action); }
.comments li + li { margin-top: .5rem; }
.sheet .field { display: grid; gap: .5rem; margin-top: .75rem; }
aside { display: grid; align-content: start; gap: .875rem; padding: 1.25rem; margin-inline: -1.25rem; background: var(--rose-peche); }
aside h2 { font-size: 1.5rem; }
aside form { display: grid; justify-items: start; gap: .875rem; }
aside .field { width: 100%; }
fieldset { margin: 0; padding: 0; border: 0; }
.wrong { font-weight: 600; }
.wrong:empty, .said:empty { display: none; }
.said { width: fit-content; padding: .25rem .625rem; background: var(--sauge); font-weight: 600; }
.said:focus { outline: none; }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .sheet { margin-inline: 0; padding-inline: 2rem; } aside { margin-inline: 0; padding: 1.75rem; } }
@media (min-width: 75rem) {
  .desk { grid-template-columns: minmax(0, 1fr) 24rem; column-gap: 2.5rem; align-items: start; }
  .top { grid-column: 1 / -1; }
  aside { position: sticky; top: 1.5rem; max-height: calc(100dvh - 3rem); overflow: auto; }
}
</style>
