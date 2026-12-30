<script setup lang="ts">
import type { FetchError } from 'ofetch'
import text from '~~/i18n/pages/carnet.fr.json'
import { emptyDraft, groupThemes, isEmptyDraft, isSamePrompt, toDraft } from '#shared/utils/notebook'
import type { Answer, Draft, PlanKind } from '#shared/utils/notebook'

/** Un plan : tout voir d'abord, puis une question par écran. Chaque réponse s'enregistre seule, et rien n'est jamais obligatoire. */
const { type } = defineProps<{ type: PlanKind }>()
const paused = usePaused()
const { data, error, refresh } = await useFetch('/api/mother/notebook/plan', { query: { type } })
const plan = useKept(data, error)
const names = text.plans[type]
const prompts = plan.value.content?.prompts ?? [], number = plan.value.content?.number ?? 0
const themes = groupThemes(prompts)

const planId = ref(plan.value.id)
const answers = reactive<Record<string, Answer | null>>(Object.fromEntries(plan.value.answers.map(answer => [answer.promptId, answer])))
const isOld = (id: string) => {
  const prompt = prompts.find(item => item.id === id), answer = answers[id]
  return Boolean(answer && prompt && !isSamePrompt(answer, prompt))
}
const drafts = reactive<Record<string, Draft>>(Object.fromEntries(prompts.map(({ id }) => [id, answers[id] && !isOld(id) ? toDraft(answers[id]) : emptyDraft()])))
const orphans = computed(() => Object.values(answers).filter((answer): answer is Answer => answer !== null && !prompts.some(({ id }) => id === answer.promptId)))
const hasAnswers = computed(() => Object.values(answers).some(Boolean))

/** Refus du serveur, par question : une autre version, ou une réponse impossible à garder. */
const conflicts = reactive<Record<string, { current: Answer | null }>>({}), refused = reactive<Record<string, 'changed' | 'phone' | 'other'>>({})
async function save(id: string): Promise<'done' | 'held'> {
  const draft = drafts[id] ?? emptyDraft()
  if (!draft.people.every(({ phone }) => isPhone(phone))) {
    refused[id] = 'phone'
    return 'held'
  }
  try {
    const result = await sendDraft<{ answer: Answer | null, id: string | null }>('/api/mother/notebook/answer', { type, promptId: id, number, rev: answers[id]?.rev ?? null, draft })
    answers[id] = result.answer
    planId.value = result.id
    return 'done'
  }
  catch (problem) {
    const { statusCode, data: body } = problem as FetchError<{ data?: { code?: string, current?: Answer | null } }>
    if (statusCode === 409 && body?.data?.code === 'conflict') conflicts[id] = { current: body.data.current ?? null }
    else if (statusCode === 409 || statusCode === 400) refused[id] = body?.data?.code === 'changed' ? 'changed' : 'other'
    else throw problem
    return 'held'
  }
}
const { state, touch, flush, retry, release, drop } = useNotebookSave(save)
function edit(id: string, draft: Draft) {
  drafts[id] = draft
  if (refused[id]) {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete refused[id]
    void release(id, false)
  }
  touch(id)
}
const conflict = computed(() => {
  const id = Object.keys(conflicts)[0]
  return id ? { id, current: conflicts[id]!.current, prompt: prompts.find(item => item.id === id)?.prompt ?? answers[id]?.prompt ?? '' } : null
})
async function settle(id: string, keepsMine: boolean) {
  const { current } = conflicts[id]!
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  delete conflicts[id]
  answers[id] = current
  if (!keepsMine) drafts[id] = current && !isOld(id) ? toDraft(current) : emptyDraft()
  await release(id, keepsMine)
  await focusTitle()
}
function erase(id: string) {
  drafts[id] = emptyDraft()
  touch(id)
}

/** La question ouverte est dans l'adresse, après le #, que le serveur ne reçoit pas : le bouton « retour » du téléphone marche. */
const route = useRoute(), router = useRouter()
const isMounted = ref(false), isRead = ref(false)
onMounted(() => isMounted.value = true)
const canWrite = computed(() => prompts.length > 0 && plan.value.accepted && !paused.value && (plan.value.canStart || planId.value !== null))
const step = computed(() => {
  const at = isMounted.value && canWrite.value ? Number(/^#question-(\d+)$/.exec(route.hash)?.[1] ?? 0) - 1 : -1
  return at >= 0 && at < prompts.length ? at : -1
})
const prompt = computed(() => prompts[step.value] ?? null)
const go = (at: number) => at >= 0 && at < prompts.length ? router.push({ hash: `#question-${at + 1}` }) : router.push({ hash: '' })
const title = useTemplateRef('title')
async function focusTitle() {
  await nextTick()
  title.value?.focus()
}
watch(step, async () => {
  void flush()
  await focusTitle()
  window.scrollTo({ top: 0 })
})
const leave = () => {
  drop()
  return navigateTo('/espace/carnet')
}
const begin = () => go(Math.max(0, prompts.findIndex(({ id }) => !answers[id])))

/** « À demander à mon équipe » : ajouté aux questions d'un rendez-vous seulement quand elle le demande. */
const asks = computed(() => Object.values(answers).filter((answer): answer is Answer => answer?.state === 'ask'))
const ask = useAuthRequest()
const asked = ref<{ id: string, message: string } | null>(null)
async function addAsks() {
  asked.value = null
  if (!await flush()) return
  const result = await ask.send<{ id: string, isNew: boolean, added: number }>('/api/mother/notebook/ask', { type, promptIds: asks.value.map(({ promptId }) => promptId) })
  if (result) asked.value = { id: result.id, message: result.added ? result.isNew ? text.plan.asksNew : text.plan.asksDone : text.plan.asksSame }
}
</script>

<template>
  <SpaceShell
    home="/espace"
    :night="!paused"
  >
    <div class="page">
      <NuxtLink
        class="back"
        to="/espace/carnet"
      ><span
        class="icon icon-back"
        aria-hidden="true"
      />{{ text.back }}</NuxtLink>
      <NotebookSaved
        v-if="canWrite"
        :state="state"
        @retry="retry"
      />
      <section
        v-if="conflict"
        class="notice other"
        role="alert"
      >
        <h2>{{ text.conflict.title }}</h2>
        <p>{{ conflict.prompt }}</p>
        <p>{{ text.conflict.text }}</p>
        <NotebookAnswer
          v-if="conflict.current"
          :answer="conflict.current"
        />
        <p v-else>
          {{ text.conflict.empty }}
        </p>
        <div class="choices">
          <button
            class="btn"
            type="button"
            @click="settle(conflict.id, true)"
          >
            {{ text.conflict.mine }}
          </button>
          <button
            class="lien"
            type="button"
            @click="settle(conflict.id, false)"
          >
            {{ text.conflict.theirs }}
          </button>
        </div>
      </section>

      <div
        v-if="prompt"
        :id="`question-${step + 1}`"
        class="question"
      >
        <p>{{ prompt.theme }}</p>
        <h1
          ref="title"
          tabindex="-1"
        >
          {{ prompt.prompt }}
        </h1>
        <p v-if="prompt.help">
          {{ prompt.help }}
        </p>
        <div
          v-if="isOld(prompt.id)"
          class="old"
        >
          <h2>{{ text.plan.old }}</h2>
          <p>{{ text.plan.oldText }}</p>
          <p><strong>{{ answers[prompt.id]!.prompt }}</strong></p>
          <NotebookAnswer :answer="answers[prompt.id]!" />
        </div>
        <div
          v-if="refused[prompt.id] === 'changed' || refused[prompt.id] === 'other'"
          class="notice"
          role="alert"
        >
          <p>{{ refused[prompt.id] === 'changed' ? text.conflict.changed : text.conflict.stopped }}</p>
          <a
            class="lien"
            :href="$route.path"
          >{{ text.conflict.reload }}</a>
        </div>
        <NotebookField
          :key="prompt.id"
          :model-value="drafts[prompt.id]!"
          :prompt="prompt"
          :phone-error="refused[prompt.id] === 'phone'"
          @update:model-value="edit(prompt.id, $event)"
        />
        <div class="choices">
          <button
            class="btn"
            type="button"
            @click="go(step + 1)"
          >
            {{ step === prompts.length - 1 ? text.plan.end : isEmptyDraft(drafts[prompt.id]!) ? text.plan.skip : text.plan.next }}
          </button>
          <button
            v-if="step"
            class="lien"
            type="button"
            @click="go(step - 1)"
          >
            {{ text.plan.previous }}
          </button>
          <button
            v-if="step < prompts.length - 1"
            class="lien"
            type="button"
            @click="go(-1)"
          >
            {{ text.plan.end }}
          </button>
        </div>
      </div>

      <template v-else>
        <h1
          ref="title"
          tabindex="-1"
        >
          {{ paused ? names.quiet : names.name }}
        </h1>
        <template v-if="paused && !isRead">
          <p class="lead">
            {{ hasAnswers ? text.plan.quiet : text.plan.empty }}
          </p>
          <button
            v-if="hasAnswers"
            class="lien"
            type="button"
            @click="isRead = true"
          >
            {{ text.plan.read }}
          </button>
        </template>
        <template v-else>
          <template v-if="!paused">
            <p
              v-if="plan.content"
              class="lead"
            >
              {{ plan.content.opening }}
            </p>
            <p v-else>
              {{ text.notReady }}
            </p>
            <p
              v-if="plan.content?.isDraft"
              class="valider"
            >
              {{ text.draft }}
            </p>
            <ContentReviewed :review="plan.content?.review" />
            <NotebookConsent
              v-if="plan.content && plan.canStart && !plan.accepted"
              @accepted="refresh()"
            />
            <p v-else-if="plan.content && !plan.canStart && !planId">
              {{ text.closed }} <NuxtLink
                class="lien"
                to="/reserver"
              >{{ text.closedLink }}</NuxtLink>
            </p>
            <button
              v-if="canWrite"
              class="btn"
              type="button"
              @click="begin"
            >
              {{ hasAnswers ? text.plan.resume : text.plan.begin }}
            </button>
          </template>
          <section
            v-for="group in themes"
            v-show="canWrite || group.items.some(({ id }) => answers[id])"
            :key="group.theme"
            class="theme"
          >
            <h2>{{ group.theme }}</h2>
            <template
              v-for="item in group.items"
              :key="item.id"
            >
              <div
                v-if="canWrite || answers[item.id]"
                class="line"
              >
                <p>{{ isOld(item.id) ? answers[item.id]!.prompt : item.prompt }}</p>
                <NotebookAnswer
                  v-if="answers[item.id]"
                  :answer="answers[item.id]!"
                />
                <button
                  v-if="canWrite"
                  class="lien"
                  type="button"
                  :aria-label="`${answers[item.id] ? text.plan.change : text.plan.write} : ${item.prompt}`"
                  @click="go(prompts.indexOf(item))"
                >
                  {{ answers[item.id] ? text.plan.change : text.plan.write }}
                </button>
              </div>
            </template>
          </section>
          <section
            v-if="orphans.length"
            class="theme"
          >
            <h2>{{ text.plan.gone }}</h2>
            <p>{{ text.plan.goneText }}</p>
            <div
              v-for="answer in orphans"
              :key="answer.promptId"
              class="line"
            >
              <p>{{ answer.prompt }}</p>
              <NotebookAnswer :answer="answer" />
              <button
                v-if="canWrite"
                class="lien"
                type="button"
                :aria-label="`${text.plan.clear} : ${answer.prompt}`"
                @click="erase(answer.promptId)"
              >
                {{ text.plan.clear }}
              </button>
            </div>
          </section>
          <section
            v-if="asks.length && !paused"
            class="asks"
          >
            <h2>{{ text.plan.asks }}</h2>
            <ul>
              <li
                v-for="answer in asks"
                :key="answer.promptId"
              >
                {{ answer.prompt }}
              </li>
            </ul>
            <p>{{ text.plan.asksText }}</p>
            <button
              class="lien"
              type="button"
              :aria-disabled="ask.pending.value"
              @click="addAsks"
            >
              {{ text.plan.asksAdd }}
            </button>
            <p role="status">
              {{ asked?.message }}
            </p>
            <NuxtLink
              v-if="asked"
              class="lien"
              :to="`/espace/rendez-vous/medicaux/${asked.id}`"
            >{{ text.plan.asksOpen }}</NuxtLink>
            <p
              v-if="ask.problem.value === 'full'"
              class="notice"
              role="alert"
            >
              {{ text.plan.asksFull }}
            </p>
            <AccountNotice
              v-else
              :problem="ask.problem.value"
              :minutes="ask.minutes.value"
            />
          </section>
          <section v-if="type === 'POSTPARTUM' && !paused">
            <h2>{{ text.plan.alert }}</h2>
            <p>{{ plan.alertReviewed ? text.plan.alertText : text.plan.alertDraft }}</p>
            <a
              class="lien"
              href="/signes-alerte"
            >{{ text.plan.alertLink }}</a>
          </section>
          <template v-if="planId">
            <NuxtLink
              v-if="hasAnswers"
              class="lien"
              :to="`/espace/feuille/${planId}`"
            >{{ text.plan.sheet }}</NuxtLink>
          </template>
        </template>
        <template v-if="planId">
          <NotebookShare
            :id="planId"
            kind="plan"
            :share="plan.share"
            :zone="plan.timezone"
            @changed="refresh()"
          />
          <NotebookRemove
            :label="text.remove.plan"
            :note="text.remove.text"
            :confirm="text.remove.confirm"
            url="/api/mother/notebook/remove"
            :body="{ kind: 'plan', id: planId }"
            @removed="leave"
          />
        </template>
        <details v-if="plan.content?.sources.length && !paused">
          <summary>{{ text.sources }}</summary>
          <ul>
            <li
              v-for="source in plan.content.sources"
              :key="source.url"
            >
              <a
                class="lien"
                :href="source.url"
                target="_blank"
                rel="noopener noreferrer"
              >{{ source.name }}</a>
            </li>
          </ul>
        </details>
      </template>
    </div>
  </SpaceShell>
</template>

<style scoped>
.page, .question { display: grid; justify-items: start; gap: 1.25rem; }
.page { max-width: 46rem; }
.page > *, .question > * { min-width: 0; }
.back { display: inline-flex; align-items: center; gap: .5rem; color: var(--gris); font-weight: 500; text-decoration: none; }
.back .icon { width: 1.125rem; height: 1.125rem; }
.saved { width: 100%; }
/* Après les questions : le titre d'abord, puis l'état d'enregistrement */
.page:not(:has(> .question)) > :is(.back, h1) { order: -1; }
h1:focus { outline: none; }
.lead { font-size: 1.0625rem; color: var(--gris); }
.question { width: 100%; gap: 1rem; scroll-margin-top: 4rem; }
.question > p:first-child { color: var(--gris); font-weight: 500; }
.choices { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem 1.75rem; margin-top: .5rem; }
.old { display: grid; gap: .5rem; width: 100%; padding: 1.125rem; background: var(--voile); border-radius: 18px; }
.other { display: grid; gap: .5rem; width: 100%; margin: 0; font-weight: 400; }
.theme { width: 100%; }
.line { display: grid; justify-items: start; align-items: center; gap: .125rem 1.5rem; padding: .875rem 0; }
.line + .line { border-top: 1px solid var(--trait); }
.line > p { font-weight: 600; }
section { display: grid; justify-items: start; gap: .5rem; }
.theme { justify-items: stretch; gap: 0; }
.asks { width: 100%; padding: 1.25rem; background: var(--voile); border-radius: 18px; }
.asks li { padding: .25rem 0; }
[role=status] { font-weight: 600; }
[role=status]:empty { display: none; }
summary { min-height: 2.75rem; padding: .5rem 0; font-weight: 600; cursor: pointer; }
@media (min-width: 48rem) { .line { grid-template-columns: minmax(0, 1fr) auto; } .line > .answer { grid-column: 1; } .line > .lien { grid-column: 2; grid-row: 1; } }
</style>
