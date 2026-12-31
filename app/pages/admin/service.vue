<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

/** Seulement ce qui est vraiment mesuré. Le reste arrive avec la mise en ligne, et le dit. */
definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh, status } = await useFetch('/api/admin/service')
const service = useKept(data, error)
const lines = computed(() => {
  const { failed, lateMails, lastMail, zone } = service.value
  return [
    { key: 'base', ok: !failed.includes('base'), text: t(failed.includes('base') ? 'admin.service.down' : 'admin.service.up') },
    { key: 'files', ok: !failed.includes('files'), text: t(failed.includes('files') ? 'admin.service.down' : 'admin.service.up') },
    { key: 'rooms', ok: service.value.hasRooms && !failed.includes('rooms'), text: t(!service.value.hasRooms ? 'admin.service.noRooms' : failed.includes('rooms') ? 'admin.service.down' : 'admin.service.up') },
    { key: 'mails', ok: !lateMails, text: lateMails ? t('admin.service.late', { n: lateMails }, lateMails) : lastMail ? t('admin.service.lastMail', { when: formatMoment(Date.parse(lastMail), zone) }) : t('admin.service.noMail') },
  ]
})
</script>

<template>
  <AdminPage
    :title="t('space.service')"
    :lead="t('admin.service.at', { when: formatMoment(Date.parse(service.now), service.zone) })"
  >
    <template #action>
      <button
        class="btn line"
        type="button"
        :aria-disabled="status === 'pending'"
        :aria-busy="status === 'pending'"
        @click="refresh()"
      >
        {{ t('admin.service.again') }}
      </button>
    </template>
    <div class="cols">
      <section aria-labelledby="now">
        <h2 id="now">
          {{ t('admin.service.now') }}
        </h2>
        <div class="rows">
          <UiRow
            v-for="line in lines"
            :key="line.key"
            :title="t(`admin.service.${line.key}`)"
            :text="line.text"
            :icon="line.ok ? 'check' : 'warning'"
            :tint="line.ok ? 'sauge' : 'beurre'"
          />
        </div>
        <p
          v-if="service.lateMails"
          class="quiet"
        >
          {{ t('admin.service.lateHelp') }}
        </p>
      </section>
      <section aria-labelledby="later">
        <h2 id="later">
          {{ t('admin.service.later') }}
        </h2>
        <p class="quiet">
          {{ t('admin.service.laterText') }}
        </p>
        <ul>
          <li
            v-for="key in (['backups', 'watch', 'alerts'] as const)"
            :key="key"
          >
            {{ t(`admin.service.${key}`) }}
          </li>
        </ul>
      </section>
    </div>
  </AdminPage>
</template>

<style scoped>
.cols { margin-top: 0; }
.quiet { margin: .375rem 0 .75rem; color: var(--gris); }
ul { margin: 0; padding: 0; list-style: none; }
.facade li { max-width: none; padding: .75rem 0; border-top: 1px solid var(--trait); }
</style>
