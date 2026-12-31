<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

/** Seulement ce qui est vraiment mesuré. Sauvegardes et alertes n'existent que sur le serveur, et la page le dit. */
definePageMeta({ access: 'admin' })
const { t, te } = useI18n()
const { data, error, refresh, status } = await useFetch('/api/admin/service')
const service = useKept(data, error)
const DAY = 26 * 60 * 60_000
const watched = computed(() => {
  const { backup, alerts, isWatched, now, zone } = service.value
  if (!isWatched) return []
  const isOld = !backup?.lastGood || Date.parse(now) - Date.parse(backup.lastGood) > DAY
  const copy = backup?.copy === 'failed' ? t('admin.service.copyFailed') : backup?.copy === 'none' ? t('admin.service.copyNone') : ''
  const backupText = !backup
    ? t('admin.service.backupNone')
    : !backup.isGood ? t('admin.service.backupBad', { when: formatMoment(Date.parse(backup.at), zone) }) : isOld ? t('admin.service.backupOld') : t('admin.service.backupGood', { when: formatMoment(Date.parse(backup.lastGood!), zone) })
  const names = (alerts ?? []).map(name => t(te(`admin.service.alertNames.${name}`) ? `admin.service.alertNames.${name}` : 'admin.service.alertNames.other'))
  return [
    { key: 'backups', ok: Boolean(backup?.isGood) && !isOld && backup?.copy !== 'failed', text: [backupText, copy].filter(Boolean).join(' ') },
    { key: 'alerts', ok: alerts?.length === 0, text: !alerts ? t('admin.service.alertsDown') : names.length ? `${new Intl.ListFormat('fr').format(names)}. ${t('admin.service.alertsHelp')}`.replace(/^./, first => first.toUpperCase()) : t('admin.service.alertsNone') },
  ]
})
const usage = computed(() => (['accounts', 'calls', 'sales'] as const).map(key => ({ key, n: service.value.usage[key] })))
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
            v-for="line in [...lines, ...watched]"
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
      <section aria-labelledby="usage">
        <h2 id="usage">
          {{ t('admin.service.usage') }}
        </h2>
        <p class="quiet">
          {{ t('admin.service.usageHelp') }}
        </p>
        <dl>
          <div
            v-for="{ key, n } in usage"
            :key="key"
          >
            <dt>{{ t(`admin.service.usage${key[0]!.toUpperCase()}${key.slice(1)}`) }}</dt>
            <dd>{{ n }}</dd>
          </div>
        </dl>
        <h3>{{ t('admin.service.usagePages') }}</h3>
        <p
          v-if="!service.usage.pages.length"
          class="quiet"
        >
          {{ t('admin.service.usageNone') }}
        </p>
        <dl v-else>
          <div
            v-for="{ page, views } in service.usage.pages"
            :key="page"
          >
            <dt>{{ page }}</dt>
            <dd>{{ views }}</dd>
          </div>
        </dl>
        <template v-if="!service.isWatched">
          <h3>{{ t('admin.service.later') }}</h3>
          <p class="quiet">
            {{ t('admin.service.laterText') }}
          </p>
        </template>
      </section>
    </div>
  </AdminPage>
</template>

<style scoped>
.cols { margin-top: 0; }
.quiet { margin: .375rem 0 .75rem; color: var(--gris); }
dl { margin: 0 0 1rem; }
dl div { display: flex; justify-content: space-between; gap: 1rem; padding: .75rem 0; border-top: 1px solid var(--trait); }
dt { min-width: 0; overflow-wrap: anywhere; }
dd { margin: 0; font-variant-numeric: tabular-nums; }
h3 { margin: 1.25rem 0 .5rem; font-size: 1rem; }
</style>
