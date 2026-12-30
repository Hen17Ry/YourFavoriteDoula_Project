<script setup lang="ts">
definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/doulas')
const list = useKept(data, error)
const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
async function invited() {
  await refresh()
  open.value = null
  await nextTick()
  status.value = t('admin.doulas.invited')
}
</script>

<template>
  <AdminPage :title="t('space.team')">
    <template #before>
      <AdminTeamTabs current="doulas" />
    </template>
    <AccountPanel
      :title="t('admin.doulas.team')"
      :status="status"
    >
      <AccountRow
        name="invite"
        main
        :label="t('admin.doulas.invite')"
        :value="open === 'invite' ? '' : t('admin.doulas.inviteHelp')"
        :action="t('admin.doulas.inviteAction')"
      >
        <AdminInvite
          @done="invited"
          @cancel="open = null"
        />
      </AccountRow>
      <p
        v-if="!list.doulas.length"
        class="empty"
      >
        {{ t('admin.doulas.none') }}
      </p>
      <div
        v-else
        class="rows"
      >
        <UiRow
          v-for="doula in list.doulas"
          :key="doula.id"
          :title="getDoulaName(doula)"
          :text="doula.missing ? t(`admin.missing.${doula.missing}`) : doula.status === 'ACTIVE' ? t('admin.doulas.activity', { calls: doula.upcomingCalls, clients: doula.clients, cohorts: doula.cohorts }) : null"
          :initial="doula.firstName"
          tint="rose"
          :to="`/admin/doulas/${doula.id}`"
        >
          <template #tag>
            <span
              class="tag"
              :class="doula.status"
            >{{ doula.invitationExpired ? t('admin.doulas.expired') : t(`admin.doulas.statuses.${doula.status}`) }}</span>
          </template>
        </UiRow>
      </div>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.empty { padding: 1rem 0; color: var(--gris); }
.rows { border-top: 1px solid var(--trait); }
.tag { margin-left: .5rem; background: var(--beurre); }
.tag.ACTIVE { background: var(--sauge); }
.tag.DISABLED { background: var(--trait); }
</style>
