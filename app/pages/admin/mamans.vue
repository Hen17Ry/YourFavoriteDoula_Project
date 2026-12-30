<script setup lang="ts">
import { formatDate, formatMoment } from '#shared/utils/zones'

/** Toutes les mères : leur formule et leur doula. Ni adresse, ni date de grossesse, ni message, ni pause. */
definePageMeta({ access: 'admin' })
const { t } = useI18n()
const STATES = ['free', 'active', 'suspended', 'ended'] as const
const state = useFilter('etat', STATES), page = usePageNumber()
const { data, error } = await useFetch('/api/admin/mothers', { query: computed(() => ({ state: state.value || undefined, page: page.value })) })
const list = useKept(data, error)
const COLUMNS = ['name', 'state', 'offer', 'doula', 'since'] as const
const TINT = { free: 'teinte-brume', active: 'teinte-sauge', suspended: 'teinte-beurre', ended: '' }
</script>

<template>
  <AdminPage :title="t('admin.mothers.title')">
    <template #before>
      <UiTabs
        :label="t('admin.mothers.filter')"
        :tabs="(['', ...STATES] as const).map(item => ({ to: { query: { etat: item || undefined } }, label: t(`admin.mothers.states.${item || 'all'}`), current: state === item }))"
      />
    </template>
    <UiEmpty
      v-if="!list.mothers.length"
      icon="heart"
      :title="t(state ? 'admin.mothers.noneHere' : 'admin.mothers.none')"
      :text="state ? undefined : t('admin.mothers.noneText')"
    />
    <div v-else>
      <table class="stack">
        <thead>
          <tr>
            <th
              v-for="key in COLUMNS"
              :key="key"
              scope="col"
            >
              {{ t(`admin.mothers.columns.${key}`) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="mother in list.mothers"
            :key="mother.id"
          >
            <th scope="row">
              <NuxtLink
                v-if="mother.saleId"
                class="lien"
                :to="`/admin/ventes/${mother.saleId}`"
              >
                {{ mother.firstName }}
              </NuxtLink>
              <template v-else>
                {{ mother.firstName }}
              </template>
            </th>
            <td :data-label="t('admin.mothers.columns.state')">
              <span
                class="tag"
                :class="TINT[mother.state]"
              >{{ t(`admin.mothers.tags.${mother.state}`) }}</span>
            </td>
            <td :data-label="t('admin.mothers.columns.offer')">
              {{ mother.offer ? mother.group ? `${mother.offer}, ${mother.group}` : mother.offer : mother.call ? t('admin.mothers.call', { when: formatMoment(Date.parse(mother.call.startsAt), list.zone) }) : t('admin.mothers.noOffer') }}
            </td>
            <td :data-label="t('admin.mothers.columns.doula')">
              {{ mother.doula?.firstName ?? mother.call?.doula.firstName ?? t('admin.mothers.noDoula') }}
            </td>
            <td :data-label="t('admin.mothers.columns.since')">
              {{ formatDate(Date.parse(mother.createdAt), list.zone) }}
            </td>
          </tr>
        </tbody>
      </table>
      <UiPages
        v-model="page"
        :has-more="list.page < list.pages"
      />
    </div>
  </AdminPage>
</template>
