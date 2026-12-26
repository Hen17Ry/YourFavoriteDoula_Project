<script setup lang="ts">
import { MESSAGE_MAX, splitLinks } from '#shared/utils/messages'
import { formatDay, formatTime } from '#shared/utils/zones'
import type { MessageLine } from '~/composables/useThread'

/**
 * Les messages, jour par jour. Une adresse écrite par une doula est montrée en entier et s'ouvre par un geste, dans un nouvel
 * onglet. Une adresse écrite par une mère reste du texte. « Lu » n'est jamais écrit : ce ne serait pas une promesse de réponse.
 */
const { messages, zone, side, name, now, edit } = defineProps<{ messages: MessageLine[], zone: string, side: 'mother' | 'doula', name: string, now: number, edit?: (id: string, text: string) => Promise<string | null> }>()
const { t } = useI18n()
const days = computed(() => {
  const groups: { day: string, lines: MessageLine[] }[] = []
  for (const line of messages) {
    const day = formatDay(Date.parse(line.at), zone)
    if (groups.at(-1)?.day === day) groups.at(-1)!.lines.push(line)
    else groups.push({ day, lines: [line] })
  }
  return groups
})
const author = ({ mine, fromMother }: MessageLine) => mine ? t('messages.you') : side === 'mother' || fromMother ? name : t('doula.messages.earlier')
const canEdit = ({ editableUntil }: MessageLine) => Boolean(edit && editableUntil && Date.parse(editableUntil) > now)

const editing = ref(''), draft = ref(''), problem = ref('')
const field = useTemplateRef<HTMLTextAreaElement[]>('field')
const pending = ref(false)
async function open(line: MessageLine) {
  editing.value = line.id
  draft.value = line.text
  problem.value = ''
  await nextTick()
  field.value?.[0]?.focus()
}
async function save(id: string) {
  if (pending.value) return
  if (!draft.value.trim()) return problem.value = t('messages.empty')
  pending.value = true
  problem.value = await edit!(id, draft.value) ?? ''
  pending.value = false
  if (!problem.value) editing.value = ''
}
</script>

<template>
  <div class="thread">
    <section
      v-for="{ day, lines } in days"
      :key="lines[0]!.id"
      :aria-label="day"
    >
      <p
        class="date"
        aria-hidden="true"
      >
        {{ day }}
      </p>
      <ol>
        <li
          v-for="line in lines"
          :key="line.id"
          :class="{ mine: line.mine }"
        >
          <p class="who">
            <strong>{{ author(line) }}</strong> <time :datetime="line.at">{{ formatTime(Date.parse(line.at), zone) }}</time>{{ line.edited ? `, ${t('messages.edited')}` : '' }}
          </p>
          <form
            v-if="editing === line.id"
            novalidate
            @submit.prevent="save(line.id)"
          >
            <div class="field">
              <label :for="`edit-${line.id}`">{{ t('messages.editLabel') }}</label>
              <textarea
                :id="`edit-${line.id}`"
                ref="field"
                v-model="draft"
                :maxlength="MESSAGE_MAX"
                :aria-describedby="`problem-${line.id}`"
                @input="problem = ''"
              />
            </div>
            <p
              :id="`problem-${line.id}`"
              class="problem"
              role="alert"
            >
              {{ problem }}
            </p>
            <AccountActions
              :label="t('messages.editSave')"
              :pending="pending"
              @cancel="editing = ''"
            />
          </form>
          <template v-else>
            <p class="text">
              <template
                v-for="(part, index) in line.fromMother ? [{ text: line.text }] : splitLinks(line.text)"
                :key="index"
              >
                <a
                  v-if="'link' in part"
                  :href="part.link"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ part.link }}</a><template v-else>
                  {{ part.text }}
                </template>
              </template>
            </p>
            <button
              v-if="canEdit(line)"
              class="lien"
              type="button"
              @click="open(line)"
            >
              {{ t('messages.edit') }}
            </button>
          </template>
        </li>
      </ol>
    </section>
  </div>
</template>

<style scoped>
.thread { display: grid; gap: 1.25rem; }
.date { width: fit-content; margin: 0 auto .75rem; padding: 0 .75rem; font-weight: 600; border-bottom: 4px solid var(--rose-clair); }
.date::first-letter { text-transform: uppercase; }
ol { display: grid; gap: .875rem; margin: 0; padding: 0; list-style: none; }
.facade li { width: fit-content; min-width: min(100%, 12rem); max-width: min(88%, 38rem); padding: .625rem .875rem .75rem; background: var(--aube); border-left: 6px solid var(--rose); }
.facade li.mine { justify-self: end; background: var(--rose-peche); border-left: 0; border-right: 6px solid var(--action); }
.facade li:has(form) { width: 100%; }
.who { font-size: 1rem; }
.who strong { font-weight: 600; }
.text { margin-top: .125rem; white-space: pre-line; overflow-wrap: anywhere; }
.text a { padding-block: .75rem; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; word-break: break-all; }
form { display: grid; gap: .5rem; margin-top: .5rem; }
textarea { min-height: 8rem; }
.problem { font-weight: 600; }
.problem:empty { display: none; }
@media (min-width: 48rem) { .facade li { max-width: min(76%, 38rem); } }
</style>
