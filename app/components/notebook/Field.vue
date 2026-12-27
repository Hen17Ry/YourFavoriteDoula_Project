<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { emptyDraft, isEmptyDraft, NAME_MAX, PEOPLE_MAX, PHONE_MAX, ROLE_MAX, TEXT_MAX } from '#shared/utils/notebook'
import type { AnswerState, Draft, Person, Prompt } from '#shared/utils/notebook'

/** Les réponses possibles d'une question. Aucune n'est présentée comme meilleure : même forme, même taille, l'ordre des contenus. */
const { prompt, phoneError = false } = defineProps<{ prompt: Prompt, phoneError?: boolean }>()
const draft = defineModel<Draft>({ required: true })
/** Plusieurs questions peuvent être à l'écran dans l'aperçu : chaque champ a son propre numéro. */
const uid = useId()
const set = (change: Partial<Draft>) => draft.value = { ...draft.value, ...change }
const valueOf = (event: Event) => (event.target as HTMLInputElement).value
function pick(choice: string, on: boolean) {
  const picks = prompt.format === 'one' ? [choice] : on ? [...draft.value.picks, choice] : draft.value.picks.filter(item => item !== choice)
  set({ picks: prompt.choices.filter(item => picks.includes(item)) })
}
const mark = (state: AnswerState, on: boolean) => set({ state: on ? state : 'answered' })
const setPerson = (index: number, change: Partial<Person>) => set({ people: draft.value.people.map((person, at) => at === index ? { ...person, ...change } : person) })
const root = useTemplateRef('root'), adder = useTemplateRef('adder')
async function addPerson() {
  set({ people: [...draft.value.people, { name: '', phone: '', role: '' }] })
  await nextTick()
  root.value?.querySelector<HTMLInputElement>(`[id="name-${uid}-${draft.value.people.length - 1}"]`)?.focus()
}
async function dropPerson(index: number) {
  set({ people: draft.value.people.filter((_, at) => at !== index) })
  await nextTick()
  adder.value?.focus()
}
</script>

<template>
  <div
    ref="root"
    class="fields"
  >
    <fieldset
      v-if="prompt.choices.length"
      :aria-label="prompt.prompt"
    >
      <label
        v-for="choice in prompt.choices"
        :key="choice"
        class="check"
      ><input
        :type="prompt.format === 'one' ? 'radio' : 'checkbox'"
        :name="`choice-${uid}`"
        :checked="draft.picks.includes(choice)"
        @change="pick(choice, ($event.target as HTMLInputElement).checked)"
      > <span>{{ choice }}</span></label>
    </fieldset>
    <template v-if="prompt.format === 'people'">
      <fieldset
        v-for="(person, index) in draft.people"
        :key="index"
        class="person"
      >
        <legend>{{ text.plan.person.replace('{n}', String(index + 1)) }}</legend>
        <div class="field">
          <label :for="`name-${uid}-${index}`">{{ text.plan.personName }}</label>
          <input
            :id="`name-${uid}-${index}`"
            :value="person.name"
            :maxlength="NAME_MAX"
            autocomplete="off"
            @input="setPerson(index, { name: valueOf($event) })"
          >
        </div>
        <div class="field">
          <label :for="`phone-${uid}-${index}`">{{ text.plan.personPhone }}</label>
          <input
            :id="`phone-${uid}-${index}`"
            :value="person.phone"
            :maxlength="PHONE_MAX"
            type="tel"
            autocomplete="off"
            :aria-invalid="phoneError && !isPhone(person.phone) ? 'true' : undefined"
            :aria-describedby="phoneError ? `error-${uid}` : undefined"
            @input="setPerson(index, { phone: valueOf($event) })"
          >
        </div>
        <div class="field wide">
          <label :for="`role-${uid}-${index}`">{{ text.plan.personRole }}</label>
          <input
            :id="`role-${uid}-${index}`"
            :value="person.role"
            :maxlength="ROLE_MAX"
            autocomplete="off"
            @input="setPerson(index, { role: valueOf($event) })"
          >
        </div>
        <button
          class="lien"
          type="button"
          :aria-label="`${text.plan.personRemove} : ${person.name || text.plan.person.replace('{n}', String(index + 1))}`"
          @click="dropPerson(index)"
        >
          {{ text.plan.personRemove }}
        </button>
      </fieldset>
      <p
        v-if="phoneError"
        :id="`error-${uid}`"
        class="error"
        role="alert"
      >
        {{ text.plan.phoneError }}
      </p>
      <button
        v-if="draft.people.length < PEOPLE_MAX"
        ref="adder"
        class="lien"
        type="button"
        @click="addPerson"
      >
        {{ text.plan.personAdd }}
      </button>
      <p>{{ text.plan.personNote }}</p>
    </template>
    <div class="field">
      <label :for="`own-${uid}`">{{ prompt.format === 'text' ? text.plan.ownOnly : text.plan.own }}</label>
      <textarea
        :id="`own-${uid}`"
        :value="draft.text"
        :maxlength="TEXT_MAX"
        :rows="prompt.format === 'text' ? 6 : 3"
        @input="set({ text: valueOf($event) })"
      />
    </div>
    <div class="states">
      <label
        v-for="state in (['unsure', 'ask'] as const)"
        :key="state"
        class="check"
      ><input
        type="checkbox"
        :checked="draft.state === state"
        @change="mark(state, ($event.target as HTMLInputElement).checked)"
      > <span>{{ text.plan[state] }}</span></label>
    </div>
    <button
      v-if="!isEmptyDraft(draft)"
      class="lien"
      type="button"
      @click="draft = emptyDraft()"
    >
      {{ text.plan.clear }}
    </button>
  </div>
</template>

<style scoped>
.fields { width: 100%; display: grid; justify-items: start; gap: 1rem; }
fieldset { width: 100%; margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
.check { min-height: 3.25rem; padding: .75rem 0; }
.check + .check { border-top: 2px solid var(--rose-clair); }
.field { width: 100%; }
.states { width: 100%; padding: 0 1rem; background: var(--creux); }
.person { display: grid; justify-items: start; gap: .75rem; padding-bottom: 1rem; border-bottom: 2px solid var(--rose-clair); }
.error { font-weight: 600; }
@media (min-width: 40rem) { .person { grid-template-columns: 1fr 1fr; } .person > :is(legend, .wide, button) { grid-column: 1 / -1; } }
</style>
