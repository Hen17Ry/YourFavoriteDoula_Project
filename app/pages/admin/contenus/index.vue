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

const status = ref(useRoute().query.efface ? text.list.removed : ''), title = ref(''), isWrong = ref(false)
const { pending, problem, minutes, send } = useAuthRequest()
const input = useTemplateRef('input')
async function create() {
  isWrong.value = title.value.trim().length < 3
  if (isWrong.value) return input.value?.[0]?.focus()
  const article = await send<{ id: string }>('/api/admin/articles', { title: title.value })
  if (article) await navigateTo(`/admin/contenus/${article.id}`)
}
</script>

<template>
  <AdminPage
    :title="text.list.title"
    :lead="text.list.lead"
  >
    <template #before>
      <p class="links">
        <NuxtLink
          class="lien"
          to="/admin/publication"
        >{{ text.list.publication }}</NuxtLink>
        <NuxtLink
          class="lien"
          to="/admin/relecteurs"
        >{{ text.list.reviewers }}</NuxtLink>
        <NuxtLink
          class="lien"
          to="/admin/avis"
        >{{ text.list.testimonials }}</NuxtLink>
      </p>
    </template>
    <AccountPanel
      v-for="{ kind, lines: list } in groups"
      :key="kind"
      :title="contents.kinds[kind]"
      :status="kind === 'ARTICLE' ? status : ''"
    >
      <p class="about">
        {{ contents.kindTexts[kind] }} <template v-if="list.length">
          {{ count(list) }}.
        </template>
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
      <component
        :is="list.length > 12 ? 'details' : 'div'"
        v-else
      >
        <summary v-if="list.length > 12">
          {{ text.list.all.replace('{n}', String(list.length)) }}
        </summary><ul>
          <li
            v-for="line in list"
            :key="line.id"
          >
            <NuxtLink
              class="lien"
              :to="`/admin/contenus/${line.id}`"
            >{{ line.name }}</NuxtLink>
            <span
              class="tag"
              :class="stateOf(line)"
            >{{ labelOf(line) }}</span>
            <span class="more"><template v-if="line.isOld">{{ text.list.old }}</template><template v-else-if="line.isOnline && line.hasChanges">{{ text.list.changed }}</template><template v-else-if="!line.isEmpty">{{ text.list.saved.replace('{date}', day(line.savedAt)) }}</template></span>
          </li>
        </ul>
      </component>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.links { display: flex; flex-wrap: wrap; gap: 0 1.75rem; margin-top: .5rem; }
.about { margin-top: .375rem; }
.none { padding: .75rem 0 1rem; }
.new { display: flex; flex-wrap: wrap; align-items: flex-end; gap: .25rem 1.25rem; margin: 1rem 0; }
.new .field { flex: 1 1 18rem; max-width: 32rem; }
.new .wrong { flex-basis: 100%; font-weight: 600; }
.wrong:empty { display: none; }
ul { padding: .5rem 0 1rem; }
li { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0 1rem; padding: .375rem 0; border-top: 2px solid var(--rose-clair); }
li .lien { justify-self: start; }
.more { grid-column: 1 / -1; }
.more:empty { display: none; }
summary { min-height: 2.75rem; padding: .625rem 0; border-top: 2px solid var(--rose-clair); font-weight: 600; cursor: pointer; }
.tag { padding: 0 .5rem; background: var(--beurre); font-weight: 600; }
.EMPTY { background: var(--rose-peche); }
.TO_REVIEW { background: var(--brume); }
.CHANGES { background: var(--abricot); }
.APPROVED, .ONLINE { background: var(--sauge); }
@media (min-width: 64rem) { li { grid-template-columns: minmax(0, 1fr) 15rem 16rem; } li .tag { justify-self: start; } .more { grid-column: auto; } }
</style>
