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
  <AdminPage :title="t('admin.doulas.title')">
    <AccountPanel
      :title="t('admin.doulas.team')"
      :status="status"
    >
      <AccountRow
        name="invite"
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
      <ul v-else>
        <li
          v-for="doula in list.doulas"
          :key="doula.id"
        >
          <NuxtLink
            class="lien"
            :to="`/admin/doulas/${doula.id}`"
          >{{ doula.firstName }}</NuxtLink>
          <span
            class="tag"
            :class="doula.status"
          >{{ doula.invitationExpired ? t('admin.doulas.expired') : t(`admin.doulas.statuses.${doula.status}`) }}</span>
          <span class="does">{{ doula.missing ? t(`admin.missing.${doula.missing}`) : doula.status === 'ACTIVE' ? t('admin.doulas.activity', { calls: doula.upcomingCalls, clients: doula.clients, cohorts: doula.cohorts }) : '' }}</span>
        </li>
      </ul>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.empty { padding: 1rem 0 1.5rem; }
ul { padding-bottom: 1rem; }
li { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: .125rem 1rem; padding: .75rem 0; border-top: 2px solid var(--rose-clair); }
li .lien { width: fit-content; font-size: 1.1875rem; }
.does { grid-column: 1 / -1; }
.tag { padding: 0 .5rem; font-weight: 600; background: var(--beurre); }
.tag.ACTIVE { background: var(--sauge); }
.tag.DISABLED { background: var(--rose-peche); }
@media (min-width: 64rem) { li { grid-template-columns: 14rem 11rem 1fr; } .tag { width: fit-content; } .does { grid-column: auto; } }
</style>
