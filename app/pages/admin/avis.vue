<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

definePageMeta({ access: 'admin' })
const words = text.testimonials
const { t, localeProperties } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/testimonials')
const list = useKept(data, error)
const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
const page = useTemplateRef('page')
const { pending, problem, minutes, send } = useAuthRequest(() => page.value!.confirmIdentity())
const { draft, reset } = useDraft(() => ({ author: '', text: '', agreedOn: '' }))
const isWrong = ref(false)
const day = (date: string) => formatLongDay(date, localeProperties.value.language)
async function finish(message: string) {
  await refresh()
  open.value = null
  await nextTick()
  status.value = message
}
async function add() {
  isWrong.value = !draft.author.trim() || draft.text.trim().length < 2 || !draft.agreedOn || Date.parse(draft.agreedOn) > Date.now()
  if (isWrong.value) return
  if (!await send('/api/admin/testimonials', { ...draft })) return void (isWrong.value = problem.value === 'invalid')
  reset()
  await finish(words.added)
}
async function show(id: string, online: boolean) {
  if (await send('/api/admin/testimonials/publish', { id, online })) await finish(words.done)
}
async function remove(id: string) {
  if (await send('/api/admin/testimonials/remove', { id })) await finish(words.done)
}
</script>

<template>
  <AdminPage
    ref="page"
    :title="$t('space.contents')"
    :lead="words.lead"
  >
    <template #before>
      <AdminSiteTabs current="testimonials" />
    </template>
    <AccountPanel
      :title="words.list"
      :status="status"
    >
      <AccountRow
        name="add"
        main
        :label="words.add"
        :value="open === 'add' ? '' : words.addHelp"
        :action="words.action"
      >
        <form
          novalidate
          @submit.prevent="add"
        >
          <div class="field">
            <label for="author">{{ words.author }}</label><input
              id="author"
              v-model="draft.author"
              type="text"
              maxlength="40"
              autocomplete="off"
            >
          </div>
          <div class="field">
            <label for="text">{{ words.text }}</label><textarea
              id="text"
              v-model="draft.text"
              maxlength="700"
              rows="5"
              aria-describedby="text-help"
            /><small id="text-help">{{ words.textHelp }}</small>
          </div>
          <div class="field">
            <label for="agreedOn">{{ words.agreedOn }}</label><input
              id="agreedOn"
              v-model="draft.agreedOn"
              type="date"
            >
          </div>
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
            :label="words.submit"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <p
        v-if="!list.length"
        class="none"
      >
        {{ words.none }}
      </p>
      <AccountRow
        v-for="item in list"
        :key="item.id"
        :name="item.id"
        :label="item.author"
        :value="`${item.isOnline ? words.online : words.offline}. ${words.agreed.replace('{date}', day(item.agreedOn))}`"
        :action="t('account.edit')"
      >
        <blockquote>{{ item.text }}</blockquote>
        <AccountNotice
          :problem="problem"
          :minutes="minutes"
        />
        <div class="acts">
          <button
            :class="item.isOnline ? 'lien' : 'btn'"
            type="button"
            :aria-disabled="pending"
            @click="show(item.id, !item.isOnline)"
          >
            {{ item.isOnline ? words.unpublish : words.publish }}
          </button>
          <p>{{ words.removeSure }}</p>
          <button
            class="lien"
            type="button"
            :aria-disabled="pending"
            @click="remove(item.id)"
          >
            {{ words.remove }}
          </button>
        </div>
      </AccountRow>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
form { display: grid; gap: 1rem; }
small { font-size: 1rem; }
blockquote { margin: 0; white-space: pre-wrap; }
.none { padding: 1rem 0 1.5rem; }
.acts { display: grid; justify-items: start; gap: .75rem; margin-top: 1rem; }
</style>
