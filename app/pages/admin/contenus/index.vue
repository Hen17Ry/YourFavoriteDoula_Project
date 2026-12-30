<script setup lang="ts">
import contents from '~~/i18n/pages/contenus.fr.json'
import text from '~~/i18n/pages/editeur.fr.json'

definePageMeta({ access: 'admin' })
const { localeProperties } = useI18n()
const { data, error } = await useFetch('/api/admin/contents')
const lines = useKept(data, error)
type Line = typeof lines.value[number]
/** Du plus long au plus court à préparer. Les numéros d'alerte et les lieux d'écoute vont ensemble. */
const GROUPS = [['MODULE'], ['WEEKLY'], ['ARTICLE'], ['SITE'], ['ALERT', 'LISTENING'], ['LEGAL'], ['PROFILE'], ['FIXED']] as const
const groups = computed(() => GROUPS.map(kinds => ({ kind: kinds[0], lines: lines.value.filter(line => (kinds as readonly string[]).includes(line.kind)) })))
const day = (date: string) => new Intl.DateTimeFormat(localeProperties.value.language, { dateStyle: 'medium' }).format(new Date(date))
const stateOf = ({ isOnline, state, isEmpty, hasChanges }: Line) => isOnline && !hasChanges ? 'ONLINE' : isEmpty && state === 'DRAFT' ? 'EMPTY' : state
const labelOf = (line: Line) => stateOf(line) === 'EMPTY' ? text.list.empty : text.states[stateOf(line) as 'DRAFT']
const count = (list: Line[]) => text.list.count.replace('{done}', String(list.filter(({ isOnline }) => isOnline).length)).replace('{total}', String(list.length))

const KINDS = GROUPS.map(([kind]) => kind)
/** Une sorte de texte à la fois : la liste entière compte plus de cent lignes. */
const kind = useFilter('sorte', KINDS, 'MODULE')
const list = computed(() => groups.value.find(group => group.kind === kind.value)!.lines)
const status = ref(useRoute().query.efface ? text.list.removed : ''), title = ref(''), isWrong = ref(false)
const { pending, problem, minutes, send } = useAuthRequest()
const input = useTemplateRef('input')
async function create() {
  isWrong.value = title.value.trim().length < 3
  if (isWrong.value) return input.value?.focus()
  const article = await send<{ id: string }>('/api/admin/articles', { title: title.value })
  if (article) await navigateTo(`/admin/contenus/${article.id}`)
}
</script>

<template>
  <AdminPage
    :title="$t('space.contents')"
  >
    <template #before>
      <AdminSiteTabs current="contents" />
    </template>
    <div class="split">
      <UiSide
        :label="text.list.sorts"
        :items="groups.map(group => ({ to: { query: { sorte: group.kind === 'MODULE' ? undefined : group.kind } }, label: contents.kinds[group.kind], detail: group.lines.length ? count(group.lines) : undefined, current: kind === group.kind }))"
      />
      <section aria-labelledby="kind">
        <h2 id="kind">
          {{ contents.kinds[kind as 'MODULE'] }}
        </h2>
        <p
          class="said"
          role="status"
        >
          {{ status }}
        </p>
        <p class="about">
          {{ contents.kindTexts[kind as 'MODULE'] }}
        </p>
        <form
          v-if="kind === 'ARTICLE'"
          class="new"
          novalidate
          @submit.prevent="create"
        >
          <div class="field">
            <label for="article">{{ text.list.newTitle }}</label>
            <input
              id="article"
              ref="input"
              v-model="title"
              type="text"
              maxlength="90"
              :aria-invalid="isWrong || undefined"
              aria-describedby="article-error"
            >
          </div>
          <button
            class="lien"
            :aria-disabled="pending"
          >
            {{ text.list.newSubmit }}
          </button>
          <p
            id="article-error"
            class="wrong"
            role="alert"
          >
            {{ isWrong ? text.list.newError : '' }}
          </p>
          <AccountNotice
            :problem="problem"
            :minutes="minutes"
          />
        </form>
        <p
          v-if="!list.length"
          class="none"
        >
          {{ kind === 'PROFILE' ? text.list.noProfile : text.list.noArticle }}
        </p>
        <div
          v-else
          class="rows"
        >
          <UiRow
            v-for="line in list"
            :key="line.id"
            :title="line.name"
            :text="line.isOld ? text.list.old : line.isOnline && line.hasChanges ? text.list.changed : line.isEmpty ? null : text.list.saved.replace('{date}', day(line.savedAt))"
            :to="`/admin/contenus/${line.id}`"
          >
            <template #tag>
              <span
                class="tag"
                :class="stateOf(line)"
              >{{ labelOf(line) }}</span>
            </template>
          </UiRow>
        </div>
      </section>
    </div>
  </AdminPage>
</template>

<style scoped>
.about { margin-top: .25rem; color: var(--gris); }
.none { padding: 1rem 0; color: var(--gris); }
.said:not(:empty) { width: fit-content; margin: .5rem 0; padding: .375rem .75rem; background: var(--sauge); border-radius: 10px; font-weight: 500; }
.new { display: flex; flex-wrap: wrap; align-items: flex-end; gap: .75rem; margin: 1.25rem 0 0; }
.new .field { flex: 1 1 18rem; max-width: 32rem; }
.new .wrong { flex-basis: 100%; font-weight: 500; color: var(--alerte); }
.wrong:empty { display: none; }
.rows { margin-top: 1.25rem; border-top: 1px solid var(--trait); }
.tag { margin-left: .5rem; background: var(--trait); }
.EMPTY { background: var(--rose-peche); }
.TO_REVIEW { background: var(--brume); }
.CHANGES { background: var(--abricot); }
.APPROVED, .ONLINE { background: var(--sauge); }
</style>
