<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

/** Le nom et la qualité d'un relecteur, et son accord pour les montrer. */
const words = text.review.name
const { open } = useAccount()
const { data, error, refresh } = await useFetch('/api/reviewer/overview')
const overview = useKept(data, error)
const person = computed(() => overview.value.reviewer)
const { pending, problem, minutes, send } = useAuthRequest()
const { draft, reset } = useDraft(() => ({ publicName: person.value.publicName, title: person.value.title }))
const shows = ref(person.value.showsName), isWrong = ref(false)
const status = useStatus()
async function save() {
  isWrong.value = draft.publicName.trim().length < 2 || draft.title.trim().length < 2
  if (isWrong.value) return
  if (!await send('/api/reviewer/profile', { ...draft, showsName: shows.value }, 'PUT')) return void (isWrong.value = problem.value === 'invalid')
  await refresh()
  close()
  status.value = words.saved
}
function close() {
  reset()
  shows.value = person.value.showsName
  isWrong.value = false
  open.value = null
}
const value = computed(() => person.value.publicName ? `${person.value.publicName}, ${person.value.title}. ${person.value.showsName ? words.isShown : words.isHidden}.` : words.none)
</script>

<template>
  <AccountPanel
    :title="words.title"
    :status="status"
  >
    <AccountRow
      name="reviewer"
      :label="words.publicName"
      :value="value"
      :action="words.edit"
    >
      <form
        novalidate
        @submit.prevent="save"
      >
        <p>{{ words.text }}</p>
        <div class="field">
          <label for="publicName">{{ words.publicName }}</label><input
            id="publicName"
            v-model="draft.publicName"
            type="text"
            maxlength="80"
            autocomplete="name"
          >
        </div>
        <div class="field">
          <label for="qualification">{{ words.qualification }}</label><input
            id="qualification"
            v-model="draft.title"
            type="text"
            maxlength="80"
            aria-describedby="qualification-help"
          ><small id="qualification-help">{{ words.qualificationHelp }}</small>
        </div>
        <label class="check"><input
          v-model="shows"
          type="checkbox"
        > <span>{{ words.shows }}</span></label>
        <p>{{ words.showsHelp }}</p>
        <p
          v-if="isWrong"
          class="notice"
          role="alert"
        >
          {{ words.error }}
        </p>
        <AccountNotice
          v-else
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="$t('account.save')"
          :pending="pending"
          @cancel="close"
        />
      </form>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
form { display: grid; gap: .75rem; }
small { font-size: 1rem; }
</style>
