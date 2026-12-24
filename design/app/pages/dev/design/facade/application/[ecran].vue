<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/facade.css'
import '@fontsource-variable/familjen-grotesk'

type Nom = 'programme' | 'plan' | 'questions'
definePageMeta({ validate: route => ['programme', 'plan', 'questions'].includes(String(route.params.ecran)) })
const { t } = useI18n()
const nom = useRoute().params.ecran as Nom
useSeoMeta({ title: () => t(`design.appli.${nom === 'programme' ? 'program' : nom}.name`), robots: 'noindex' })
</script>

<template>
  <div class="dev-design facade">
    <main>
      <h1 class="cache">
        {{ t(`design.appli.${nom === 'programme' ? 'program' : nom}.name`) }}
      </h1><FacadeEcran :nom="nom" />
    </main>
    <DevMock />
  </div>
</template>

<style scoped>
main > :deep(.ecran) { min-height: calc(100dvh - 2.75rem); max-width: 30rem; margin-inline: auto; }
.facade { background: var(--lilas); }
</style>
