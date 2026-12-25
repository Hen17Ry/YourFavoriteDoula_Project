<script setup lang="ts">
definePageMeta({ access: 'setup' })
const { t } = useI18n()
const { query } = useRoute()
const showsCodes = ref(false)
useSeoMeta({ title: () => `${t(showsCodes.value ? 'auth.recovery.title' : 'auth.activate.title')} · ${t('home.title')}`, robots: 'noindex' })
</script>

<template>
  <AuthWindow>
    <TwoFactorSetup
      :return-to="query.retour?.toString()"
      @codes="showsCodes = true"
      @done="openPage"
    />
    <template
      v-if="!showsCodes"
      #after
    >
      <LogoutButton :label="t('auth.leave')" />
    </template>
  </AuthWindow>
</template>
