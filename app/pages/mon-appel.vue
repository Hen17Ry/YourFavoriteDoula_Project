<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('call.title')} · ${t('home.title')}`, robots: 'noindex' })
// Adresse des anciens e-mails : son jeton n'ouvre plus rien. Il quitte la barre d'adresse, et l'appel se retrouve en se connectant.
useLinkToken()
</script>

<template>
  <AuthWindow>
    <AuthState
      :title="t('call.oldTitle')"
      :text="t('call.oldText')"
      :action="t('call.oldAction')"
      to="/connexion?retour=/espace/rendez-vous/appel"
    />
    <template #after>
      <p>
        {{ t('call.oldNone') }} <NuxtLink
          class="lien"
          to="/inscription"
        >{{ t('auth.signup.submit') }}</NuxtLink>
      </p>
    </template>
  </AuthWindow>
</template>
