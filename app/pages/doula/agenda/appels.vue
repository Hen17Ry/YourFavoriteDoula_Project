<script setup lang="ts">
import { CALL_NOTE_MAX, callNoteSchema, FOLLOW_UP_MAX, followUpSchema, LEADS } from '#shared/utils/calls'
import { formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.calls.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error, refresh } = await useFetch('/api/doula/calls')
if (error.value) throw createError({ status: error.value.statusCode ?? 503, fatal: true })
// Une relecture qui échoue garde la dernière liste connue à l'écran.
const list = shallowRef(data.value!)
watch(data, (value) => {
  if (value) list.value = value
})
type Call = typeof list.value.upcoming[number]

/** Depuis « Aujourd'hui », l'appel à conclure est déjà ouvert. */
const asked = useRoute().query.appel
const open = ref<string | null>(typeof asked === 'string' ? asked : null)
provide(openRowKey, open)
const upcomingStatus = useStatusOf(open), pastStatus = useStatusOf(open)
const now = ref(Date.now())
const note = ref(''), noteError = ref('')
watch(note, () => noteError.value = '')
const cancelling = ref(false), proposing = ref(false)
watch(open, () => {
  proposing.value = false
  writing.value = false
  note.value = ''
  cancelling.value = false
  now.value = Date.now()
})

const { pending, problem, minutes, send } = useAuthRequest()
const when = (call: Call) => formatMoment(Date.parse(call.startsAt), list.value.timezone)
const theirs = (call: Call) => t('doula.calls.theirs', { when: formatMoment(Date.parse(call.startsAt), call.timezone), city: getZoneCity(call.timezone) })
const hasStarted = (call: Call) => Date.parse(call.startsAt) <= now.value

async function cancel(call: Call) {
  noteError.value = callNoteSchema.safeParse(note.value).success ? '' : t('doula.calls.noteError')
  if (noteError.value) return document.getElementById(`note-${call.id}`)?.focus()
  const result = await send('/api/doula/calls/cancel', { id: call.id, note: note.value.trim() })
  const isGone = problem.value === 'expired'
  if (!result && !isGone) return
  problem.value = null
  await refresh()
  open.value = null
  await nextTick()
  upcomingStatus.value = t(isGone ? 'doula.calls.gone' : 'doula.calls.cancelled')
}
async function mark(call: Call, status: 'COMPLETED' | 'NO_SHOW') {
  if (!await send('/api/doula/calls/mark', { id: call.id, status })) return
  await refresh()
  open.value = null
  await nextTick()
  pastStatus.value = t('doula.calls.marked')
}
/** « Pas adapté » : une note pour elle, et un mot pour la mère, à partir du modèle de l'équipe. */
const writing = ref(false), letter = reactive({ reason: '', message: '', lead: '' }), letterErrors = reactive({ reason: '', message: '' })
watch(() => letter.message, () => letterErrors.message = '')
watch(() => letter.reason, () => letterErrors.reason = '')
function write() {
  Object.assign(letter, { reason: '', message: list.value.followUp, lead: '' })
  Object.assign(letterErrors, { reason: '', message: '' })
  writing.value = true
}
async function unsuitable(call: Call, on: boolean) {
  if (on) {
    letterErrors.message = followUpSchema.safeParse(letter.message).success ? '' : t('doula.calls.messageError')
    letterErrors.reason = callNoteSchema.safeParse(letter.reason).success ? '' : t('doula.calls.messageError')
    const wrong = letterErrors.message ? 'message' : letterErrors.reason ? 'reason' : null
    if (wrong) return document.getElementById(`${wrong}-${call.id}`)?.focus()
  }
  if (!await send('/api/doula/calls/unsuitable', on ? { id: call.id, on, reason: letter.reason, message: letter.message, lead: letter.message.trim() && letter.lead ? letter.lead : null } : { id: call.id, on })) return
  await refresh()
  open.value = null
  await nextTick()
  pastStatus.value = t('doula.calls.marked')
}
const followUpOf = ({ notices }: Call) => notices.some(({ sentAt }) => sentAt) ? 'sent' : notices.length ? 'pending' : 'none'
async function proposed(message: 'sent' | 'stale') {
  await refresh()
  open.value = null
  await nextTick()
  pastStatus.value = t(`doula.proposal.${message}`)
}
</script>

<template>
  <SpaceShell home="/doula">
    <DoulaAgendaTop
      current="calls"
      :text="t('doula.calls.zone', { city: getZoneCity(list.timezone) })"
    />
    <div class="front">
      <AccountPanel
        v-for="kind in (['upcoming', 'past'] as const)"
        :key="kind"
        :title="t(`doula.calls.${kind}`)"
        :status="kind === 'upcoming' ? upcomingStatus : pastStatus"
      >
        <p
          v-if="!list[kind].length"
          class="empty"
        >
          {{ t(kind === 'upcoming' ? 'doula.calls.noUpcoming' : 'doula.calls.noPast') }} <NuxtLink
            v-if="kind === 'upcoming'"
            class="lien"
            to="/doula/agenda/horaires"
          >{{ t('doula.calls.seeHours') }}</NuxtLink>
        </p>
        <AccountRow
          v-for="call in list[kind]"
          :key="call.id"
          :name="call.id"
          :label="when(call)"
          :action="call.status === 'CANCELLED' ? '' : t('doula.calls.see')"
        >
          <template #value>
            <p>{{ call.firstName }}, {{ (call.channel === 'PHONE' ? t('doula.calls.phone') : t('doula.calls.video')).toLowerCase() }}</p>
            <p
              v-if="kind === 'past'"
              class="tag"
              :class="call.status"
            >
              {{ t(`doula.calls.status.${call.status}`) }}
            </p>
            <p
              v-if="call.notSuitableAt"
              class="tag"
            >
              {{ t('doula.calls.unsuitableDone') }}
            </p>
            <p
              v-else-if="list.proposals[call.id]"
              class="tag"
              :class="list.proposals[call.id]"
            >
              {{ t(`doula.proposal.states.${list.proposals[call.id]}`) }}
            </p>
            <p
              v-else-if="list.conflicts.includes(call.id)"
              class="tag BOOKED"
            >
              {{ t('doula.calls.conflict') }}
            </p>
          </template>
          <p v-if="kind === 'upcoming' && list.conflicts.includes(call.id)">
            {{ t('doula.calls.conflictText') }}
          </p>
          <p v-if="call.timezone !== list.timezone">
            {{ theirs(call) }}
          </p>
          <dl>
            <div>
              <dt>{{ t('doula.calls.email') }}</dt>
              <dd>
                <a
                  class="lien"
                  :href="`mailto:${call.email}`"
                >{{ call.email }}</a>
              </dd>
            </div>
            <div v-if="call.phone">
              <dt>{{ t('doula.calls.number') }}</dt>
              <dd>
                <a
                  class="lien"
                  :href="`tel:${call.phone}`"
                >{{ call.phone }}</a>
              </dd>
            </div>
          </dl>
          <a
            v-if="kind === 'upcoming' && call.channel === 'VIDEO'"
            class="btn"
            :href="`/doula/appel/${call.id}`"
          >{{ t('doula.calls.join') }}</a>
          <AgendaAdd
            v-if="kind === 'upcoming'"
            :item="call"
            :room="call.channel === 'VIDEO'"
            side="doula"
          />
          <template v-if="call.status === 'COMPLETED' && (!list.proposals[call.id] || list.proposals[call.id] === 'expired')">
            <DoulaProposal
              v-if="proposing"
              :call-id="call.id"
              :first-name="call.firstName"
              :timezone="list.timezone"
              :self="list.firstName"
              @done="proposed('sent')"
              @stale="proposed('stale')"
              @cancel="proposing = false"
            />
            <div
              v-else-if="call.notSuitableAt"
              class="after"
            >
              <p>{{ t('doula.calls.unsuitableText', { name: call.firstName }) }}</p>
              <p>{{ t(`doula.calls.followUp.${followUpOf(call)}`) }}</p>
              <p v-if="call.notSuitableNote">
                {{ t('doula.calls.reasonOwn', { text: call.notSuitableNote }) }}
              </p>
              <button
                class="lien"
                type="button"
                :aria-disabled="pending"
                @click="unsuitable(call, false)"
              >
                {{ t('doula.calls.unsuitableUndo') }}
              </button>
            </div>
            <form
              v-else-if="writing"
              @submit.prevent="unsuitable(call, true)"
            >
              <h3>{{ t('doula.calls.unsuitableTitle', { name: call.firstName }) }}</h3>
              <p>{{ t('doula.calls.unsuitableLead') }}</p>
              <div
                v-for="field in (['message', 'reason'] as const)"
                :key="field"
                class="field"
              >
                <label :for="`${field}-${call.id}`">{{ t(`doula.calls.${field}`) }}</label>
                <textarea
                  :id="`${field}-${call.id}`"
                  v-model="letter[field]"
                  :class="{ long: field === 'message' }"
                  :maxlength="field === 'message' ? FOLLOW_UP_MAX : CALL_NOTE_MAX"
                  :aria-invalid="letterErrors[field] ? 'true' : undefined"
                  :aria-describedby="`${field}-help-${call.id} ${field}-error-${call.id}`"
                />
                <p :id="`${field}-help-${call.id}`">
                  {{ t(`doula.calls.${field}Help`, { n: FOLLOW_UP_MAX }) }}
                </p>
                <p
                  :id="`${field}-error-${call.id}`"
                  class="problem"
                  role="alert"
                >
                  {{ letterErrors[field] }}
                </p>
              </div>
              <div
                v-if="letter.message.trim()"
                class="field"
              >
                <label :for="`lead-${call.id}`">{{ t('doula.calls.lead') }}</label>
                <select
                  :id="`lead-${call.id}`"
                  v-model="letter.lead"
                >
                  <option value="">
                    {{ t('doula.calls.leads.none') }}
                  </option>
                  <option
                    v-for="lead in LEADS"
                    :key="lead"
                    :value="lead"
                  >
                    {{ t(`doula.calls.leads.${lead}`) }}
                  </option>
                </select>
              </div>
              <AccountActions
                :label="t(letter.message.trim() ? 'doula.calls.unsuitableSubmit' : 'doula.calls.unsuitableSubmitAlone')"
                :pending="pending"
                :back="t('doula.calls.unsuitableBack')"
                @cancel="writing = false"
              />
            </form>
            <div
              v-else
              class="after"
            >
              <h3>{{ t('doula.calls.after') }}</h3>
              <p>{{ t('doula.calls.afterText', { name: call.firstName }) }}</p>
              <div class="actions">
                <button
                  class="btn"
                  type="button"
                  @click="proposing = true"
                >
                  {{ t(list.proposals[call.id] ? 'doula.proposal.again' : 'doula.proposal.action') }}
                </button>
                <button
                  class="btn line"
                  type="button"
                  @click="write"
                >
                  {{ t('doula.calls.unsuitable') }}
                </button>
              </div>
            </div>
          </template>
          <div
            v-if="hasStarted(call) && !list.proposals[call.id] && !proposing && !writing && !call.notSuitableAt"
            class="mark"
            role="group"
            :aria-label="t('doula.calls.how')"
          >
            <p>{{ t('doula.calls.how') }}</p>
            <button
              :class="call.status === 'BOOKED' ? 'btn' : 'lien'"
              type="button"
              :aria-disabled="pending"
              @click="mark(call, 'COMPLETED')"
            >
              {{ t('doula.calls.done') }}
            </button>
            <button
              class="lien"
              type="button"
              @click="mark(call, 'NO_SHOW')"
            >
              {{ t('doula.calls.absent') }}
            </button>
            <p class="help">
              {{ t('doula.calls.absentHelp') }}
            </p>
          </div>
          <template v-else-if="!hasStarted(call)">
            <button
              v-if="!cancelling"
              class="lien cancel"
              type="button"
              @click="cancelling = true"
            >
              {{ t('doula.calls.cancel') }}
            </button>
            <form
              v-else
              @submit.prevent="cancel(call)"
            >
              <div class="field">
                <label :for="`note-${call.id}`">{{ t('doula.calls.note') }}</label>
                <textarea
                  :id="`note-${call.id}`"
                  v-model="note"
                  :maxlength="CALL_NOTE_MAX"
                  :aria-invalid="noteError ? 'true' : undefined"
                  :aria-describedby="`help-${call.id} error-${call.id}`"
                />
                <p :id="`help-${call.id}`">
                  {{ t('doula.calls.noteHelp') }}
                </p>
                <p
                  :id="`error-${call.id}`"
                  class="problem"
                  role="alert"
                >
                  {{ noteError }}
                </p>
              </div>
              <AccountActions
                :label="t('doula.calls.cancelSubmit')"
                :pending="pending"
                :back="t('doula.calls.keep')"
                @cancel="cancelling = false"
              />
            </form>
          </template>
          <AccountNotice
            :problem="problem"
            :minutes="minutes"
          />
        </AccountRow>
      </AccountPanel>
    </div>
  </SpaceShell>
</template>

<style scoped>
.front { display: grid; gap: 2.5rem; align-items: start; }
.front > * { min-width: 0; }
.empty, .help { color: var(--gris); }
.empty { padding: .5rem 0; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
form { display: grid; gap: 1rem; }

.tag { margin-top: .25rem; background: var(--trait); }
.tag.COMPLETED, .tag.accepted { background: var(--sauge); }
.tag.sent { background: var(--brume); }
.tag.BOOKED { background: var(--beurre); }
dl { margin: .75rem 0; }
dt { font-weight: 600; }
dd { margin: 0; overflow-wrap: anywhere; }
.cancel { display: flex; margin-top: .5rem; }
.after { display: grid; justify-items: start; gap: .5rem; }
.after h3 { font-size: 1.0625rem; }
.after .actions { margin-top: .5rem; }
.mark { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.5rem; margin-top: 1rem; }
.mark p { width: 100%; font-weight: 600; }
.mark .help { font-weight: 400; }
.field .long { min-height: 13rem; }
.after + .mark { padding-top: 1rem; border-top: 1px solid var(--trait); }
@media (min-width: 75rem) { .front { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4rem; } }
</style>
