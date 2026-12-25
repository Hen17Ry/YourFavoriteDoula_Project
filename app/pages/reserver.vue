<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
usePublicPage({ title: () => `${t('site.booking.title')} · ${t('home.title')}`, description: () => t('site.booking.description') })
const contact = getContent('contactEmail').value
</script>

<!-- Remplacée à l'étape 5 par la vraie réservation. Ne promet rien et ne demande rien. -->
<template>
  <PublicPage
    :title="t('site.booking.title')"
    :lead="t('site.booking.lead')"
  >
    <div class="body">
      <div class="call">
        <p>{{ t('site.booking.text') }}</p>
        <template v-if="contact">
          <p>{{ t('site.booking.write') }}</p>
          <p>
            <a
              class="btn"
              :href="`mailto:${contact}`"
            >{{ t('site.booking.email') }}</a>
          </p>
        </template>
        <p v-else>
          {{ t('site.booking.later') }} <ContentMark of="contactEmail" />
        </p>
        <p class="urgent">
          {{ t('site.booking.urgent') }}
          <a
            class="lien"
            href="/signes-alerte"
          >{{ t('landing.pied.alert') }}</a>
        </p>
      </div>
      <div class="expect">
        <h2>{{ t('site.booking.expect') }}</h2>
        <ul>
          <li
            v-for="n in 3"
            :key="n"
          >
            {{ t(`site.booking.points.${n}`) }}
          </li>
        </ul>
      </div>
    </div>
  </PublicPage>
</template>

<style scoped>
.call, .expect { padding: 2.5rem 1.25rem 3rem; }
.call { display: grid; gap: 1.25rem; align-content: start; font-size: 1.1875rem; }
.urgent { padding-top: 1.25rem; border-top: 2px solid var(--rose-clair); }
.urgent a { display: flex; width: fit-content; }
.expect { background: var(--sauge); }
h2 { font-size: 1.75rem; }
ul { margin-top: 1rem; }
li { padding: .875rem 0; border-top: 2px solid var(--craie); font-size: 1.1875rem; font-weight: 500; }
@media (min-width: 40rem) { .call, .expect { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  .body { display: grid; grid-template-columns: 7fr 5fr; }
  .call { padding: 4rem 3.5rem 5rem; }
  .expect { padding: 4rem 3.5rem 5rem; }
}
</style>
