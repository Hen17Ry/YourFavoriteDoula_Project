<script setup lang="ts">
import { MESSAGE_MAX, TEMPLATE_TITLE_MAX } from '#shared/utils/messages'

/** Les réponses types de la doula. Celle qui oriente vers un soignant se modifie, mais ne s'efface pas. */
const { data, error, refresh } = await useFetch('/api/doula/messages/templates')
const list = useKept(data, error)
const { t } = useI18n()
const open = inject(openRowKey)!
const status = useStatusOf(open)
const draft = reactive({ title: '', body: '' })
const wrong = ref<'title' | 'body' | null>(null)
const { pending, problem, minutes, send } = useAuthRequest()
watch(open, (name) => {
  const item = list.value.templates.find(({ id }) => `template-${id}` === name)
  Object.assign(draft, { title: item?.title ?? '', body: item?.body ?? '' })
  wrong.value = null
  problem.value = null
})
const form = useTemplateRef<HTMLElement[]>('form')
async function finish(message: string) {
  await refresh()
  open.value = null
  await nextTick()
  status.value = message
}
async function save(id: string | null) {
  wrong.value = !draft.title.trim() || draft.title.length > TEMPLATE_TITLE_MAX ? 'title' : !draft.body.trim() || draft.body.length > MESSAGE_MAX ? 'body' : null
  if (wrong.value) {
    await nextTick()
    return [form.value].flat()[0]?.querySelector<HTMLElement>('[aria-invalid]')?.focus()
  }
  if (await send('/api/doula/messages/templates', { ...id ? { id } : {}, title: draft.title, body: draft.body }, id ? 'PUT' : 'POST')) await finish(t('doula.templates.saved'))
}
async function remove(id: string) {
  if (await send('/api/doula/messages/templates/remove', { id })) await finish(t('doula.templates.removed'))
}
const rows = computed(() => [...list.value.templates.map(item => ({ ...item, key: `template-${item.id}` })), { id: null, key: 'template-new', kind: 'NORMAL' as const, title: '', body: '' }])
</script>

<template>
  <AccountPanel
    :title="t('doula.templates.title')"
    :status="status"
  >
    <p class="lead">
      {{ t('doula.templates.text') }} <ContentMark of="replyTemplates" />
    </p>
    <AccountRow
      v-for="item in rows"
      :key="item.key"
      :name="item.key"
      :label="item.id ? item.title : t('doula.templates.new')"
      :value="item.kind === 'URGENT' ? t('doula.templates.urgent') : undefined"
      :action="item.id ? t('account.edit') : t('doula.templates.add')"
    >
      <form
        ref="form"
        novalidate
        @submit.prevent="save(item.id)"
      >
        <div
          v-for="key in (['title', 'body'] as const)"
          :key="key"
          class="field"
        >
          <label :for="`template-${key}`">{{ t(key === 'title' ? 'doula.templates.name' : 'doula.templates.body') }}</label>
          <component
            :is="key === 'title' ? 'input' : 'textarea'"
            :id="`template-${key}`"
            :value="draft[key]"
            :rows="key === 'body' ? 7 : undefined"
            :aria-invalid="wrong === key ? 'true' : undefined"
            :aria-describedby="`template-${key}-error`"
            @input="(event: Event) => { draft[key] = (event.target as HTMLInputElement).value; wrong = null }"
          />
          <p
            :id="`template-${key}-error`"
            class="problem"
            role="alert"
          >
            {{ wrong === key ? t(`doula.templates.${key === 'title' ? 'nameError' : 'bodyError'}`, { max: key === 'title' ? TEMPLATE_TITLE_MAX : MESSAGE_MAX }) : '' }}
          </p>
        </div>
        <p
          v-if="problem === 'full'"
          class="notice"
          role="alert"
        >
          {{ t('doula.templates.full') }}
        </p>
        <AccountNotice
          v-else
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="t('account.save')"
          :pending="pending"
          @cancel="open = null"
        />
        <button
          v-if="item.id && item.kind === 'NORMAL'"
          class="lien"
          type="button"
          @click="remove(item.id)"
        >
          {{ t('doula.templates.remove') }}
        </button>
      </form>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
.lead { margin: .5rem 0; }
form { display: grid; gap: 1rem; }
form > .lien { justify-self: start; }
.notice { margin: 0; }
.problem { font-weight: 600; }
.problem:empty { display: none; }
</style>
