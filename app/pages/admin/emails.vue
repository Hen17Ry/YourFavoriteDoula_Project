<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'
import text from '~~/i18n/pages/editeur.fr.json'

/** Les textes des e-mails et les délais des rappels. Un texte changé part aux prochains envois, jamais à un e-mail déjà parti. */
definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/mails')
const list = useKept(data, error)
type Line = typeof list.value.texts[number]
const GROUPS = ['call', 'callDoula', 'agenda', 'sale', 'waiting', 'doulaChanged', 'workGiven', 'workTaken', 'invitation', 'reviewerInvitation', 'accessEnded', 'weekly'] as const
/** Une partie à la fois : les délais, puis un sujet. Chaque moment se déplie. */
const PARTS = ['delays', 'sending', ...GROUPS] as const
const group = useFilter('sujet', PARTS, 'delays')
/** Le moment où l'e-mail part est écrit en majuscules dans la clé : « call.subject.BOOKED ». */
const momentOf = (key: string) => key.split('.').find(part => /^[A-Z_]+$/.test(part)) ?? (key.startsWith('waiting.help') ? 'HELP' : '')
const moments = computed(() => {
  const lines = list.value.texts.filter(({ key }) => key.startsWith(`${group.value}.`))
  return [...new Set(lines.map(({ key }) => momentOf(key)))].sort((a, b) => Number(!a) - Number(!b)).map(moment => ({ moment, lines: lines.filter(({ key }) => momentOf(key) === moment) }))
})
/** Où ce texte se trouve dans l'e-mail : l'objet, le bouton, ou une phrase. */
const placeOf = ({ key }: Line) => /subject/i.test(key) ? 'subject' : /button$/i.test(key) ? 'button' : /^agenda\.(solo|group)\./.test(key) ? key.split('.')[1] as 'solo' | 'group' : 'sentence'

/** À l'écran, « {when} » se lit « [date et heure] ». Le vrai mot revient à l'enregistrement, et le serveur le vérifie. */
const SLOTS = Object.entries(text.slots).map(([name, word]) => [`{${name}}`, `[${word}]`] as const)
const toWords = (line: string) => SLOTS.reduce((result, [slot, word]) => result.replaceAll(slot, word), line)
const toSlots = (line: string) => SLOTS.reduce((result, [slot, word]) => result.replaceAll(word, slot), line)
const slotsOf = (line: string) => [...new Set(toWords(line).match(/\[[^\]]+\]/g) ?? [])]

const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open), timing = useStatusOf(open), sent = useStatusOf(open)
const frame = useTemplateRef('frame')
const { pending, problem, minutes, send } = useAuthRequest(() => frame.value!.confirmIdentity())
const draft = ref(''), refused = ref('')
const FIRST = [3, 6, 12, 24, 48, 72], LAST = [30, 60, 90, 120], PUSH = [5, 10, 15]
const withCurrent = (choices: number[], current: number) => [...new Set([...choices, current])].sort((a, b) => a - b)
const delays = reactive({ firstReminderHours: 24, lastReminderMinutes: 120, pushReminderMinutes: 10 })
watch(open, (name) => {
  draft.value = toWords(list.value.texts.find(({ key }) => key === name)?.text ?? '')
  Object.assign(delays, { firstReminderHours: list.value.firstReminderHours, lastReminderMinutes: list.value.lastReminderMinutes, pushReminderMinutes: list.value.pushReminderMinutes })
  refused.value = ''
  problem.value = null
}, { immediate: true })
watch(draft, () => refused.value = '')
async function finish(box: typeof status, message: string) {
  await refresh()
  open.value = null
  await nextTick()
  box.value = message
}
/** La partie où le message « Enregistré » s'affiche. */
const where = ref<string | null>(null)
async function save(key: string, line: string | null) {
  const result = await send<{ ok: boolean, problem: string | null }>('/api/admin/mails', { key, text: line }, 'PUT')
  if (!result) return
  if (result.problem) return void (refused.value = result.problem)
  where.value = momentOf(key)
  await finish(status, t(line === null ? 'admin.mails.restored' : 'account.saved'))
}
async function saveDelays() {
  if (await send('/api/admin/settings', { ...delays }, 'PUT')) await finish(timing, t('account.saved'))
}
const reply = ref('')
watch(open, () => reply.value = list.value.sending.replyEmail ?? '')
async function saveReply() {
  const email = reply.value.trim()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return void (refused.value = 'reply')
  if (await send('/api/admin/settings', { replyEmail: email || null }, 'PUT')) await finish(sent, t('account.saved'))
}
/** Un nombre rond d'heures se lit mieux que 120 minutes. */
const inWords = (minutes: number) => minutes % 60 ? t('doula.hours.breakValue', { n: minutes }, minutes) : t('doula.hours.minNoticeValue', { n: minutes / 60 }, minutes / 60)
</script>

<template>
  <AdminPage
    ref="frame"
    :title="t('space.mails')"
    :lead="t('admin.mails.lead')"
  >
    <div class="split">
      <UiSide
        :label="t('admin.mails.subjects')"
        :items="PARTS.map(item => ({ to: { query: { sujet: item === 'delays' ? undefined : item } }, label: t(item === 'delays' || item === 'sending' ? `admin.mails.${item}` : `admin.mails.groups.${item}`), current: group === item }))"
        @go="open = null"
      />
      <div class="moments">
        <AccountPanel
          v-if="group === 'delays'"
          :title="t('admin.mails.delays')"
          :status="timing"
        >
          <AccountRow
            name="delays"
            :label="t('admin.mails.reminders')"
            :value="t('admin.mails.remindersValue', { first: t('doula.hours.minNoticeValue', { n: list.firstReminderHours }, list.firstReminderHours), last: inWords(list.lastReminderMinutes), push: inWords(list.pushReminderMinutes) })"
            :action="t('account.edit')"
          >
            <form @submit.prevent="saveDelays">
              <div class="field">
                <label for="first">{{ t('admin.mails.first') }}</label>
                <select
                  id="first"
                  v-model="delays.firstReminderHours"
                >
                  <option
                    v-for="n in withCurrent(FIRST, list.firstReminderHours)"
                    :key="n"
                    :value="n"
                  >
                    {{ t('doula.hours.minNoticeValue', { n }, n) }}
                  </option>
                </select>
              </div>
              <div class="field">
                <label for="last">{{ t('admin.mails.last') }}</label>
                <select
                  id="last"
                  v-model="delays.lastReminderMinutes"
                >
                  <option
                    v-for="n in withCurrent(LAST, list.lastReminderMinutes)"
                    :key="n"
                    :value="n"
                  >
                    {{ t('doula.hours.breakValue', { n }, n) }}
                  </option>
                </select>
              </div>
              <div class="field">
                <label for="push">{{ t('admin.mails.push') }}</label>
                <select
                  id="push"
                  v-model="delays.pushReminderMinutes"
                >
                  <option
                    v-for="n in withCurrent(PUSH, list.pushReminderMinutes)"
                    :key="n"
                    :value="n"
                  >
                    {{ t('doula.hours.breakValue', { n }, n) }}
                  </option>
                </select>
              </div>
              <AdminNotice
                :problem="problem"
                :minutes="minutes"
              />
              <AccountActions
                :label="t('account.save')"
                :pending="pending"
                @cancel="open = null"
              />
            </form>
          </AccountRow>
        </AccountPanel>
        <template v-else-if="group === 'sending'">
          <AccountPanel
            :title="t('admin.mails.sending')"
            :status="sent"
          >
            <AccountRow
              name="reply"
              :label="t('admin.mails.reply')"
              :value="list.sending.replyEmail ?? (list.sending.contactEmail ? t('admin.mails.replyContact', { email: list.sending.contactEmail }) : t('admin.mails.replyNone'))"
              :action="t('account.edit')"
            >
              <form
                novalidate
                @submit.prevent="saveReply"
              >
                <div class="field">
                  <label for="reply">{{ t('admin.mails.replyLabel') }}</label>
                  <input
                    id="reply"
                    v-model="reply"
                    type="email"
                    inputmode="email"
                    autocomplete="off"
                    :aria-invalid="refused === 'reply' ? 'true' : undefined"
                    aria-describedby="reply-help reply-error"
                    @input="refused = ''"
                  >
                  <p id="reply-help">
                    {{ t('admin.mails.replyHelp') }}
                  </p>
                  <p
                    id="reply-error"
                    class="problem"
                    role="alert"
                  >
                    {{ refused === 'reply' ? t('auth.email.invalid') : '' }}
                  </p>
                </div>
                <AdminNotice
                  :problem="problem"
                  :minutes="minutes"
                />
                <AccountActions
                  :label="t('account.save')"
                  :pending="pending"
                  @cancel="open = null"
                />
              </form>
            </AccountRow>
          </AccountPanel>
          <h2 class="next">
            {{ t('admin.mails.usage') }}
          </h2>
          <p>{{ list.sending.usage ? t('admin.mails.usageValue', { today: list.sending.usage.today, daily: list.sending.usage.daily || '∞', month: list.sending.usage.month, monthly: list.sending.usage.monthly || '∞' }) : t('admin.mails.usageNone') }}</p>
          <p
            v-if="list.sending.usage?.isNear"
            class="notice"
          >
            {{ t(list.sending.usage.isHeld ? 'admin.mails.held' : 'admin.mails.near') }}
          </p>
          <h2 class="next">
            {{ t('admin.mails.refusals') }}
          </h2>
          <p>{{ t(list.sending.refusals.people.length || list.sending.refusals.unknown ? 'admin.mails.refusalsText' : 'admin.mails.refusalsNone') }}</p>
          <div class="rows">
            <UiRow
              v-for="person in list.sending.refusals.people"
              :key="person.id"
              :title="t('admin.mails.refusal', { name: person.firstName, when: formatMoment(Date.parse(person.at), list.sending.zone) })"
              :text="t(`admin.mails.kinds.${person.kind === 'BOUNCED' && !person.isPermanent ? 'LATER' : person.kind}`)"
              icon="warning"
              tint="beurre"
            />
          </div>
          <p v-if="list.sending.refusals.unknown">
            {{ t('admin.mails.refusalsUnknown', { n: list.sending.refusals.unknown }, list.sending.refusals.unknown) }}
          </p>
        </template>
        <template v-else>
          <h2>{{ t(`admin.mails.groups.${group}`) }}</h2>
          <details
            v-for="{ moment, lines } in moments"
            :key="group + moment"
            :open="moments.length === 1 || where === moment || undefined"
          >
            <summary>
              <span class="name">{{ moment ? t(`admin.mails.moments.${moment}`) : t(moments.length > 1 ? 'admin.mails.moments.always' : 'admin.mails.moments.only') }}</span>
              <span
                v-if="lines.some(line => line.changedAt)"
                class="tag"
              >{{ t('admin.mails.changed') }}</span>
              <span
                class="icon icon-down"
                aria-hidden="true"
              />
            </summary>
            <p
              v-if="where === moment && status"
              class="saved"
              role="status"
            >
              {{ status }}
            </p>
            <AccountRow
              v-for="line in lines"
              :key="line.key"
              :name="line.key"
              :label="t(`admin.mails.places.${placeOf(line)}`)"
              :action="t('account.edit')"
            >
              <template #value>
                <p>{{ toWords(line.text) }}</p>
                <p
                  v-if="line.changedAt"
                  class="tag"
                >
                  {{ t('admin.mails.changed') }}
                </p>
              </template>
              <form
                novalidate
                @submit.prevent="save(line.key, toSlots(draft))"
              >
                <div class="field">
                  <label :for="line.key">{{ t('admin.mails.text') }}</label>
                  <textarea
                    :id="line.key"
                    v-model="draft"
                    :rows="placeOf(line) === 'sentence' ? 4 : 2"
                    :maxlength="line.max + 100"
                    :aria-invalid="refused ? 'true' : undefined"
                    :aria-describedby="`${line.key}-help ${line.key}-error`"
                  />
                  <p
                    :id="`${line.key}-help`"
                    class="help"
                  >
                    {{ slotsOf(line.original).length ? t('admin.mails.slots', { list: slotsOf(line.original).join(', ') }) : t('admin.mails.max', { n: line.max }) }}
                  </p>
                  <p
                    :id="`${line.key}-error`"
                    class="problem"
                    role="alert"
                  >
                    {{ refused ? t(`admin.mails.problems.${refused}`, { n: line.max }) : '' }}
                  </p>
                </div>
                <AdminNotice
                  :problem="problem"
                  :minutes="minutes"
                />
                <AccountActions
                  :label="t('account.save')"
                  :pending="pending"
                  @cancel="open = null"
                />
                <button
                  v-if="line.changedAt"
                  class="lien"
                  type="button"
                  :aria-disabled="pending"
                  @click="save(line.key, null)"
                >
                  {{ t('admin.mails.restore') }}
                </button>
              </form>
            </AccountRow>
          </details>
        </template>
      </div>
    </div>
  </AdminPage>
</template>

<style scoped>
.moments { min-width: 0; }
h2 { margin-bottom: .75rem; }
.next { margin-top: 2rem; }
details { border-top: 1px solid var(--trait); }
summary { display: flex; align-items: center; gap: .75rem; min-height: 3.25rem; font-weight: 600; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary .name { min-width: 0; flex: 1; }
summary .icon { flex: none; width: 1.125rem; height: 1.125rem; transition: transform .15s; }
[open] > summary .icon { transform: rotate(180deg); }
summary .tag { margin: 0; }
[open] > summary .tag { display: none; }
.saved { margin-bottom: .5rem; font-weight: 500; }
@media (prefers-reduced-motion: reduce) { summary .icon { transition: none; } }
form { display: grid; gap: 1rem; }
form > .lien { justify-self: start; }
.tag { margin-top: .25rem; background: var(--brume); }
.help { font-size: .875rem; color: var(--gris); }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
