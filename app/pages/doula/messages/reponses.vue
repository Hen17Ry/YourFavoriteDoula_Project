<script setup lang="ts">
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.templates.title')} · ${t('home.title')}`, robots: 'noindex' })
provide(openRowKey, ref(null))
</script>

<template>
  <SpaceShell home="/doula">
    <UiTop
      :title="t('doula.templates.title')"
      :text="t('doula.templates.text')"
      :back="{ to: '/doula/messages', label: t('doula.messages.back') }"
    />
    <div class="narrow">
      <MessageTemplates />
    </div>
  </SpaceShell>
</template>
