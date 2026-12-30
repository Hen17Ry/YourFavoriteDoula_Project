<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'
import { formatMoment } from '#shared/utils/zones'

/** Une seule recherche pour tout. Ce qui est écrit ici part dans la demande, jamais dans l'adresse de la page. */
definePageMeta({ access: 'admin' })
const { t } = useI18n()
type Found = InternalApi['/api/admin/search']['post']
const text = ref(''), wrong = ref(''), found = shallowRef<Found | null>(null), asked = ref('')
const { pending, problem, minutes, send } = useAuthRequest()
const field = useTemplateRef('field')
onMounted(() => field.value?.focus())
async function search() {
  const words = text.value.trim()
  wrong.value = words.length < 2 ? t('admin.search.short') : ''
  if (wrong.value) return field.value?.focus()
  const result = await send<Found>('/api/admin/search', { text: words })
  if (!result) return
  found.value = result
  asked.value = words
}
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const lines = computed(() => {
  if (!found.value) return []
  const { users, calls, cohorts, contents } = found.value
  const ROLE_TO: Record<string, string> = { DOULA: '/admin/doulas/', REVIEWER: '/admin/doulas/relecteurs' }
  const LOOK = { MOTHER: { icon: 'heart', tint: 'rose' }, DOULA: { icon: 'clients', tint: 'lilas' }, REVIEWER: { icon: 'publication', tint: 'brume' }, ADMIN: { icon: 'settings', tint: 'abricot' } } as const
  return [
    ...users.map(({ id, firstName, role, doula, saleId }) => ({ id, title: firstName, text: doula ? t('admin.search.with', { role: t(`admin.search.roles.${role}`), doula }) : t(`admin.search.roles.${role}`), ...LOOK[role], to: role === 'MOTHER' ? saleId ? `/admin/ventes/${saleId}` : undefined : role === 'DOULA' ? ROLE_TO.DOULA + id : ROLE_TO[role] })),
    ...calls.map(({ id, firstName, startsAt, doula }) => ({ id, title: t('admin.search.call', { name: firstName }), text: `${formatMoment(Date.parse(startsAt), zone)}, ${t('admin.calls.with', { name: doula.firstName })}`, icon: 'phone', tint: 'brume' as const, to: Date.parse(startsAt) > Date.now() ? '/admin/appels' : '/admin/appels?periode=past' })),
    ...cohorts.map(({ id, name }) => ({ id, title: name, text: t('admin.search.cohort'), icon: 'cohorts', tint: 'lilas' as const, to: '/admin/groupes' })),
    ...contents.map(({ id, name }) => ({ id, title: name, text: t('admin.search.content'), icon: 'contents', tint: 'sauge' as const, to: `/admin/contenus/${id}` })),
  ]
})
</script>

<template>
  <AdminPage :title="t('admin.search.title')">
    <form
      class="find"
      role="search"
      novalidate
      @submit.prevent="search"
    >
      <div class="field">
        <label for="search">{{ t('admin.search.label') }}</label>
        <input
          id="search"
          ref="field"
          v-model="text"
          type="search"
          maxlength="100"
          autocomplete="off"
          :aria-invalid="wrong ? 'true' : undefined"
          aria-describedby="search-error"
          @input="wrong = ''"
        >
      </div>
      <button
        class="btn"
        :aria-disabled="pending"
        :aria-busy="pending"
      >
        {{ t('admin.search.submit') }}
      </button>
      <p
        id="search-error"
        class="problem"
        role="alert"
      >
        {{ wrong }}
      </p>
      <AccountNotice
        :problem="problem"
        :minutes="minutes"
      />
    </form>
    <section
      v-if="found"
      class="narrow"
      aria-live="polite"
    >
      <h2>{{ t('admin.search.count', { n: lines.length, text: asked }, lines.length) }}</h2>
      <template v-if="!lines.length">
        <p>{{ t('admin.search.noneText') }}</p>
        <NuxtLink
          class="lien"
          to="/admin/mamans"
        >{{ t('admin.search.noneAction') }}</NuxtLink>
      </template>
      <div class="rows">
        <UiRow
          v-for="line in lines"
          :key="line.id"
          :title="line.title"
          :text="line.text"
          :icon="line.icon"
          :tint="line.tint"
          :to="line.to"
        />
      </div>
    </section>
  </AdminPage>
</template>

<style scoped>
.find { display: flex; flex-wrap: wrap; align-items: end; gap: .75rem; max-width: 46rem; }
.find .field { flex: 1 1 16rem; }
.problem { width: 100%; font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
