<script setup lang="ts">
import type { FetchError } from 'ofetch'
import type { VisitView } from '~~/server/utils/visits'
import type { SerializeObject } from 'nitropack/types'
import text from '~~/i18n/pages/carnet.fr.json'
import { ANSWER_MAX, ITEMS_MAX, KIND_MAX, NOTES_MAX, PLACE_MAX, QUESTION_MAX, TASK_MAX } from '#shared/utils/notebook'
import type { VisitBody } from '#shared/utils/notebook'
import { getZoneCity } from '#shared/utils/zones'

/** Un rendez-vous médical : les questions avant, les notes après. Tout s'enregistre seul. */
definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${text.title} · ${t('home.title')}`, robots: 'noindex' })
const paused = usePaused()
const id = useRoute().params.id as string
const { data, error, refresh } = await useFetch('/api/mother/notebook/visits/detail', { query: { id } })
const visit = useKept(data, error)
type Version = SerializeObject<VisitView>

const body = reactive<VisitBody>(structuredClone(toRaw(visit.value.body)) as VisitBody)
const day = ref(visit.value.day ?? ''), time = ref(toTime(visit.value.minute))
let revision = visit.value.revision
const startsAt = ref(visit.value.startsAt), reminderOff = ref(false)
const isHalf = computed(() => Boolean(day.value) !== Boolean(time.value))
const conflict = shallowRef<{ current: Version | null } | null>(null), isRefused = ref(false)

async function save(): Promise<'done' | 'held'> {
  // Une date sans heure : le reste s'enregistre, et l'écran dit que la date attend
  const when = isHalf.value ? startsAt.value ? toWhen(visit.value.day!, toTime(visit.value.minute)) : null : toWhen(day.value, time.value)
  try {
    const result = await sendDraft<{ revision: string, reminderOff: boolean }>('/api/mother/notebook/visits', { id, revision, when, body: toRaw(body) })
    revision = result.revision
    if (result.reminderOff) reminderOff.value = true
    const isMoved = !isHalf.value && (when?.day !== visit.value.day || when?.minute !== visit.value.minute)
    if (isMoved) await reload()
    return 'done'
  }
  catch (problem) {
    const { statusCode, data: answer } = problem as FetchError<{ data?: { code?: string, current?: Version | null } }>
    if (statusCode === 409 && answer?.data?.code === 'conflict') conflict.value = { current: answer.data.current ?? null }
    else if (statusCode === 409 || statusCode === 400) isRefused.value = true
    else throw problem
    return 'held'
  }
}
/** Relit la date, le rappel et le partage. Ce qu'elle écrit à l'écran ne bouge pas. */
async function reload() {
  await refresh()
  startsAt.value = visit.value.startsAt
}
const { state, touch, flush, retry, release, drop } = useNotebookSave(save)
const change = () => {
  if (isRefused.value) {
    isRefused.value = false
    void release('visit', false)
  }
  touch('visit')
}
watch([body, day, time], change)
function take(version: Version) {
  Object.assign(body, structuredClone(version.body))
  day.value = version.day ?? ''
  time.value = toTime(version.minute)
}
async function settle(keepsMine: boolean) {
  const { current } = conflict.value!
  revision = current!.revision
  if (!keepsMine) take(current!)
  // Le changement ci-dessus ne doit pas repartir comme une correction
  await nextTick()
  conflict.value = null
  await release('visit', keepsMine)
  await reload()
}

const root = useTemplateRef('root'), status = ref('')
const focus = async (selector: string) => {
  await nextTick()
  root.value?.querySelector<HTMLElement>(selector)?.focus()
}
const newQuestion = ref(''), newTask = ref('')
function addQuestion(value: string) {
  if (!value.trim() || body.questions.length >= ITEMS_MAX) return
  body.questions.push({ id: crypto.randomUUID(), text: value.trim(), state: 'todo', answer: '' })
}
function submitQuestion() {
  addQuestion(newQuestion.value)
  newQuestion.value = ''
  void focus('#new-question')
}
function move(index: number, step: -1 | 1) {
  const to = index + step, [item] = body.questions.splice(index, 1)
  body.questions.splice(to, 0, item!)
  status.value = text.visit.movedTo.replace('{from}', String(index + 1)).replace('{to}', String(to + 1))
  // Au bord de la liste, ce bouton disparaît : l'autre prend sa place
  const isEdge = step < 0 ? to === 0 : to === body.questions.length - 1
  void focus(`#q-${item!.id} .${(step < 0) === isEdge ? 'down' : 'up'}`)
}
function dropQuestion(index: number) {
  body.questions.splice(index, 1)
  void focus('#new-question')
}
function submitTask() {
  if (!newTask.value.trim() || body.tasks.length >= ITEMS_MAX) return
  body.tasks.push({ id: crypto.randomUUID(), text: newTask.value.trim(), done: false })
  newTask.value = ''
  void focus('#new-task')
}
function dropTask(index: number) {
  body.tasks.splice(index, 1)
  void focus('#new-task')
}
const ideas = computed(() => (visit.value.content?.examples ?? []).filter(example => !body.questions.some(question => question.text === example)))

const carry = useAuthRequest()
const carried = ref<{ id: string, message: string } | null>(null)
const unasked = computed(() => body.questions.filter(({ state: is, text: words }) => is === 'todo' && words.trim()))
async function carryAll() {
  carried.value = null
  if (!await flush()) return
  const ids = unasked.value.map(question => question.id)
  const result = await carry.send<{ id: string }>('/api/mother/notebook/visits/carry', { id, questions: ids })
  if (!result) return
  await refresh()
  revision = visit.value.revision
  for (const question of body.questions) if (ids.includes(question.id)) question.state = 'moved'
  carried.value = { id: result.id, message: t('mother.notebook.carried', { n: ids.length }, ids.length) }
}
const leave = () => {
  drop()
  return navigateTo('/espace/rendez-vous/medicaux')
}
const download = () => downloadEvent({ id, moves: 0, startsAt: visit.value.startsAt!, endsAt: new Date(Date.parse(visit.value.startsAt!) + 3_600_000).toISOString(), title: text.visit.calendar.event, description: '' })
</script>

<template>
  <SpaceShell
    home="/espace"
    :night="!paused"
  >
    <div
      ref="root"
      class="page"
    >
      <NuxtLink
        class="back"
        to="/espace/rendez-vous/medicaux"
      ><span
        class="icon icon-back"
        aria-hidden="true"
      />{{ text.visits }}</NuxtLink>
      <NotebookSaved
        :state="state"
        @retry="retry"
      />
      <section
        v-if="conflict"
        class="notice other"
        role="alert"
      >
        <template v-if="conflict.current">
          <h2>{{ text.conflict.visitTitle }}</h2>
          <p>{{ text.conflict.text }}</p>
          <NotebookVisitView :visit="{ ...conflict.current.body, startsAt: conflict.current.startsAt, timezone: conflict.current.timezone }" />
          <div class="choices">
            <button
              class="btn"
              type="button"
              @click="settle(true)"
            >
              {{ text.conflict.mine }}
            </button>
            <button
              class="lien"
              type="button"
              @click="settle(false)"
            >
              {{ text.conflict.theirs }}
            </button>
          </div>
        </template>
        <p v-else>
          {{ text.conflict.gone }}
        </p>
      </section>
      <p
        v-if="isRefused"
        class="notice"
        role="alert"
      >
        {{ text.conflict.stopped }}
      </p>
      <h1>{{ body.kind || text.visit.untitled }}</h1>

      <div class="both">
        <div class="main">
          <section aria-labelledby="facts">
            <h2 id="facts">
              {{ text.visit.facts }}
            </h2>
            <div class="grid">
              <div class="field wide">
                <label for="kind">{{ text.visit.kind }}</label>
                <input
                  id="kind"
                  v-model="body.kind"
                  :maxlength="KIND_MAX"
                  autocomplete="off"
                >
              </div>
              <div class="field">
                <label for="day">{{ text.visit.day }}</label>
                <input
                  id="day"
                  v-model="day"
                  type="date"
                >
              </div>
              <div class="field">
                <label for="time">{{ text.visit.time }}</label>
                <input
                  id="time"
                  v-model="time"
                  type="time"
                  aria-describedby="zone"
                >
                <p id="zone">
                  {{ text.visit.zone.replace('{city}', getZoneCity(visit.timezone)) }}
                </p>
              </div>
              <div class="field wide">
                <label for="place">{{ text.visit.place }}</label>
                <input
                  id="place"
                  v-model="body.place"
                  :maxlength="PLACE_MAX"
                  autocomplete="off"
                  aria-describedby="place-help"
                >
                <p id="place-help">
                  {{ text.visit.placeHelp }}
                </p>
              </div>
            </div>
            <p role="status">
              {{ isHalf ? text.visit.both : reminderOff ? text.visit.reminder.dateOff : '' }}
            </p>
          </section>

          <section aria-labelledby="questions">
            <h2 id="questions">
              {{ text.visit.questions }}
            </h2>
            <p v-if="body.questions.length">
              {{ text.visit.questionsText }}
            </p>
            <p
              class="cache"
              role="status"
            >
              {{ status }}
            </p>
            <ol v-if="body.questions.length">
              <li
                v-for="(question, index) in body.questions"
                :id="`q-${question.id}`"
                :key="question.id"
              >
                <div class="field">
                  <label
                    :for="`text-${question.id}`"
                    class="cache"
                  >{{ text.visit.question.replace('{n}', String(index + 1)) }}</label>
                  <textarea
                    :id="`text-${question.id}`"
                    v-model="question.text"
                    rows="2"
                    :maxlength="QUESTION_MAX"
                  />
                </div>
                <p
                  v-if="question.state === 'moved'"
                  class="moved"
                >
                  {{ text.visit.carried }}
                </p>
                <div class="tools">
                  <label
                    v-if="question.state !== 'moved'"
                    class="check"
                  ><input
                    type="checkbox"
                    :checked="question.state === 'asked'"
                    :aria-label="`${text.visit.asked} : ${question.text}`"
                    @change="question.state = ($event.target as HTMLInputElement).checked ? 'asked' : 'todo'"
                  > <span>{{ text.visit.asked }}</span></label>
                  <span class="move">
                    <button
                      v-if="index"
                      class="up"
                      type="button"
                      :aria-label="text.visit.up.replace('{n}', String(index + 1))"
                      @click="move(index, -1)"
                    ><span
                      class="icon icon-up"
                      aria-hidden="true"
                    /></button>
                    <button
                      v-if="index < body.questions.length - 1"
                      class="down"
                      type="button"
                      :aria-label="text.visit.down.replace('{n}', String(index + 1))"
                      @click="move(index, 1)"
                    ><span
                      class="icon icon-down"
                      aria-hidden="true"
                    /></button>
                    <button
                      type="button"
                      :aria-label="text.visit.drop.replace('{n}', String(index + 1))"
                      @click="dropQuestion(index)"
                    ><span
                      class="icon icon-remove"
                      aria-hidden="true"
                    /></button>
                  </span>
                </div>
                <div
                  v-if="question.state === 'asked' || question.answer"
                  class="field"
                >
                  <label :for="`answer-${question.id}`">{{ text.visit.answer }}</label>
                  <textarea
                    :id="`answer-${question.id}`"
                    v-model="question.answer"
                    rows="3"
                    :maxlength="ANSWER_MAX"
                  />
                </div>
              </li>
            </ol>
            <form
              v-if="body.questions.length < ITEMS_MAX"
              class="new"
              @submit.prevent="submitQuestion"
            >
              <div class="field">
                <label for="new-question">{{ text.visit.newQuestion }}</label>
                <input
                  id="new-question"
                  v-model="newQuestion"
                  :maxlength="QUESTION_MAX"
                  autocomplete="off"
                >
              </div>
              <button class="btn line">
                {{ text.visit.newQuestionAdd }}
              </button>
            </form>
            <p v-else>
              {{ text.visit.limit }}
            </p>
            <details v-if="ideas.length && body.questions.length < ITEMS_MAX && !paused">
              <summary>{{ text.visit.examples }}</summary>
              <p
                v-if="visit.content?.isDraft"
                class="valider"
              >
                {{ text.draft }}
              </p>
              <ContentReviewed :review="visit.content?.review" />
              <ul>
                <li
                  v-for="idea in ideas"
                  :key="idea"
                >
                  <button
                    class="lien idea"
                    type="button"
                    @click="addQuestion(idea)"
                  >
                    {{ text.visit.exampleAdd.replace('{text}', idea) }}
                  </button>
                </li>
              </ul>
            </details>
          </section>

          <section aria-labelledby="after">
            <h2 id="after">
              {{ text.visit.after }}
            </h2>
            <div class="field">
              <label for="notes">{{ text.visit.notes }}</label>
              <textarea
                id="notes"
                v-model="body.notes"
                rows="5"
                :maxlength="NOTES_MAX"
              />
            </div>
            <h3>{{ text.visit.tasks }}</h3>
            <ul v-if="body.tasks.length">
              <li
                v-for="(task, index) in body.tasks"
                :key="task.id"
                class="task"
              >
                <label class="check"><input
                  v-model="task.done"
                  type="checkbox"
                  :aria-label="`${text.visit.taskDone} : ${task.text}`"
                ></label>
                <div class="field">
                  <label
                    :for="`task-${task.id}`"
                    class="cache"
                  >{{ text.visit.task.replace('{n}', String(index + 1)) }}</label>
                  <input
                    :id="`task-${task.id}`"
                    v-model="task.text"
                    :maxlength="TASK_MAX"
                    autocomplete="off"
                  >
                </div>
                <span class="move"><button
                  type="button"
                  :aria-label="text.visit.taskDrop.replace('{n}', String(index + 1))"
                  @click="dropTask(index)"
                ><span
                  class="icon icon-remove"
                  aria-hidden="true"
                /></button></span>
              </li>
            </ul>
            <form
              v-if="body.tasks.length < ITEMS_MAX"
              class="new"
              @submit.prevent="submitTask"
            >
              <div class="field">
                <label for="new-task">{{ text.visit.newTask }}</label>
                <input
                  id="new-task"
                  v-model="newTask"
                  :maxlength="TASK_MAX"
                  autocomplete="off"
                >
              </div>
              <button class="btn line">
                {{ text.visit.newTaskAdd }}
              </button>
            </form>
            <div v-if="unasked.length">
              <button
                class="lien"
                type="button"
                :aria-disabled="carry.pending.value"
                @click="carryAll"
              >
                {{ text.visit.carry }}
              </button>
              <p>{{ text.visit.carryText }}</p>
            </div>
            <p role="status">
              {{ carried?.message }}
            </p>
            <NuxtLink
              v-if="carried"
              class="lien"
              :to="`/espace/rendez-vous/medicaux/${carried.id}`"
            >{{ text.visit.carryOpen }}</NuxtLink>
            <p
              v-if="carry.problem.value === 'full' || carry.problem.value === 'closed'"
              class="notice"
              role="alert"
            >
              {{ carry.problem.value === 'full' ? text.plan.asksFull : text.closed }}
            </p>
            <AccountNotice
              v-else
              :problem="carry.problem.value"
              :minutes="carry.minutes.value"
            />
            <NuxtLink
              class="lien"
              to="/espace/rendez-vous/medicaux"
            >{{ text.visit.next }}</NuxtLink>
          </section>
        </div><div class="side">
          <NotebookReminder
            v-if="!paused"
            :visit="visit"
            @changed="reload"
          />
          <section v-if="startsAt">
            <h2>{{ text.visit.calendar.title }}</h2>
            <p>{{ text.visit.calendar.text }} {{ text.visit.calendar.later }}</p>
            <button
              class="lien"
              type="button"
              @click="download"
            >
              {{ text.visit.calendar.action }}
            </button>
          </section>
          <NuxtLink
            class="lien"
            :to="`/espace/feuille/${id}`"
          >{{ text.visit.sheet }}</NuxtLink>
          <NotebookShare
            :id="id"
            kind="visit"
            :share="visit.share"
            :zone="visit.timezone"
            @changed="reload"
          />
          <NotebookRemove
            :label="text.remove.visit"
            :note="text.remove.text"
            :confirm="text.remove.confirm"
            url="/api/mother/notebook/remove"
            :body="{ kind: 'visit', id }"
            @removed="leave"
          />
        </div>
      </div>
    </div>
  </SpaceShell>
</template>

<style scoped>
.page { display: grid; justify-items: start; gap: 1.5rem; }
.page > * { min-width: 0; }
.back { display: inline-flex; align-items: center; gap: .5rem; color: var(--gris); font-weight: 500; text-decoration: none; }
.back .icon { width: 1.125rem; height: 1.125rem; }
.saved { width: 100%; }
section { display: grid; justify-items: start; gap: .75rem; width: 100%; align-content: start; }
.other { margin: 0; font-weight: 400; }
.choices { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem 1.75rem; }
.grid, .new { display: grid; gap: 1rem; width: 100%; }
.new { justify-items: start; gap: .625rem; }
.field { width: 100%; }
.field p { margin-top: .25rem; font-size: .875rem; color: var(--gris); }
.field textarea { min-height: 0; }
ol, ul { width: 100%; margin: 0; padding: 0; list-style: none; }
.facade ol li { display: grid; gap: .25rem; max-width: none; padding: .875rem 0; border-bottom: 1px solid var(--trait); }
.tools { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.move { display: flex; margin-left: auto; }
.move button { display: grid; place-content: center; width: 2.75rem; padding: 0; color: inherit; background: none; border: 0; border-radius: 12px; cursor: pointer; }
.move button:hover { background: var(--survol); }
.move .icon { width: 1.25rem; height: 1.25rem; }
.moved { width: fit-content; padding: 0 .625rem; border-radius: 8px; font-size: .875rem; font-weight: 600; background: var(--brume); }
.task { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .5rem; padding: .375rem 0; }
.idea { text-align: left; }
summary { min-height: 2.75rem; padding: .5rem 0; font-weight: 600; cursor: pointer; }
[role=status] { font-weight: 600; }
[role=status]:empty { display: none; }
@media (min-width: 40rem) { .new { grid-template-columns: minmax(0, 1fr) auto; align-items: end; } .grid { grid-template-columns: 1fr 1fr; } .wide { grid-column: 1 / -1; } }
/* Sur grand écran : ce qu'elle écrit à gauche, les réglages à droite */
.main, .side { display: grid; gap: 2rem; align-content: start; width: 100%; min-width: 0; }
.side > * + * { padding-top: 1.5rem; border-top: 1px solid var(--trait); }
.both { display: grid; gap: 2.25rem; width: 100%; }
@media (min-width: 64rem) { .both { grid-template-columns: minmax(0, 1.6fr) minmax(17.5rem, 1fr); gap: 3.5rem; } }
</style>
