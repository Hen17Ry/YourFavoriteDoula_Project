<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${text.profile.title} · ${t('home.title')}`, robots: 'noindex' })
const { data, error, refresh } = await useFetch('/api/doula/profile')
const profile = useKept(data, error)
const { pending, problem, minutes, send } = useAuthRequest()
const accepts = ref(false), status = ref('')
async function agree(agreed: boolean) {
  if (!await send('/api/doula/profile/photo', { agreed }, 'PUT')) return
  await refresh()
  accepts.value = false
  status.value = agreed ? text.profile.agreed : text.profile.withdrawn
}
</script>

<template>
  <SpaceShell home="/doula">
    <ContentEditor
      :id="profile.id"
      home="/doula"
      preview="/doula/profil/apercu"
    />
    <section
      class="photo"
      aria-labelledby="photo"
    >
      <h2 id="photo">
        {{ text.profile.photo }}
      </h2>
      <p
        class="said"
        role="status"
      >
        {{ status }}
      </p>
      <p>{{ profile.photoAgreed ? text.profile.photoYes : text.profile.photoNo }}</p>
      <AccountNotice
        :problem="problem"
        :minutes="minutes"
      />
      <template v-if="profile.photoAgreed">
        <p>{{ text.profile.withdrawText }}</p>
        <button
          class="lien"
          type="button"
          :aria-disabled="pending"
          @click="agree(false)"
        >
          {{ text.profile.withdraw }}
        </button>
      </template>
      <label
        v-else
        class="check"
      ><input
        v-model="accepts"
        type="checkbox"
        @change="accepts && agree(true)"
      > <span>{{ text.profile.agree }}</span></label>
    </section>
  </SpaceShell>
</template>

<style scoped>
.photo { display: grid; justify-items: start; gap: .75rem; max-width: 46rem; margin-top: 2rem; padding: 1.5rem 1.25rem; background: var(--lilas); }
h2 { font-size: 1.5rem; }
.said { font-weight: 600; }
.said:empty { display: none; }
</style>
