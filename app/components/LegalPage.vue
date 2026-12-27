<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'
import type { Block } from '#shared/utils/blocks'
import type { LegalKey } from '#shared/utils/content-fields'

/** Mentions légales, confidentialité, conditions de vente et charte, publiées depuis l'administration. */
const { page, preview = null } = defineProps<{ page: LegalKey, preview?: InternalApi['/api/content/legal']['get'] | null }>()
const { t, localeProperties } = useI18n()
const { data: online } = await useFetch('/api/content/legal', { key: page, query: { page }, immediate: preview === null })
const data = computed(() => preview ?? online.value)
if (!data.value) throw createError({ statusCode: 503, statusMessage: 'Service Unavailable', fatal: true })
if (!preview) usePublicPage({ title: () => `${data.value?.title} · ${t('home.title')}`, description: () => data.value?.description ?? '' })

const language = computed(() => localeProperties.value.language)
const { contact, retentionDays, prices } = useSite()
/** Chaque titre ouvre une partie, avec son lien dans le sommaire. */
const sections = computed(() => (data.value?.body ?? []).reduce<{ title: string, blocks: Block[] }[]>((list, block) => {
  if (block.kind === 'title' || !list.length) list.push({ title: block.kind === 'title' ? block.text : '', blocks: [] })
  if (block.kind !== 'title') list.at(-1)!.blocks.push(block)
  return list
}, []))
const anchor = (index: number) => `partie-${index + 1}`
/** Les lignes que le site remplit lui-même : une information absente le dit. */
const lines = (name: string) => {
  const { company = [], director = null, hosting = null, mediator = null, training = [] } = data.value ?? {}
  const one = (value: string | null) => [{ label: t(`site.legal.fields.${name}`), value }]
  switch (name) {
    case 'company': return company.map(({ name, value }) => ({ label: t(`site.legal.fields.${name}`), value }))
    case 'director': return one(director)
    case 'hosting': return one(hosting)
    case 'mediator': return one(mediator)
    case 'contact': return one(contact.value)
    case 'training': return training.length ? training.map(({ name, value }) => ({ label: name, value })) : one(null)
    default: return []
  }
}
</script>

<template>
  <PublicPage
    v-if="data"
    :title="data.title"
    :lead="data.lead"
  >
    <div class="legal">
      <nav :aria-label="data.title">
        <ol>
          <li
            v-for="(section, index) in sections"
            :key="index"
          >
            <a
              v-if="section.title"
              :href="`#${anchor(index)}`"
            >{{ section.title }}</a>
          </li>
        </ol>
      </nav>
      <div class="text">
        <p
          class="state"
          :class="{ ready: data.review }"
        >
          {{ data.review ? t('site.legal.updated', { name: data.review.name, date: formatLongDay(data.review.at, language) }) : t('site.legal.draft') }}
        </p>
        <section
          v-for="(section, index) in sections"
          :id="anchor(index)"
          :key="index"
        >
          <h2 v-if="section.title">
            {{ section.title }}
          </h2>
          <ContentBlocks
            :blocks="section.blocks"
            :level="3"
          >
            <template #auto="{ part: name }">
              <ul v-if="name === 'prices'">
                <li v-if="prices.group">
                  {{ t('site.legal.group', { price: formatPrice(prices.group, language) }) }}
                </li>
                <li v-if="prices.solo">
                  {{ t('site.legal.solo', { price: formatPrice(prices.solo, language) }) }}
                </li>
              </ul>
              <div v-else-if="name === 'role'">
                <h3>{{ t('site.legal.does') }}</h3>
                <ul>
                  <li
                    v-for="line in data.role.yes"
                    :key="line"
                  >
                    {{ line }}
                  </li>
                </ul>
                <h3>{{ t('site.legal.doesNot') }}</h3>
                <ul>
                  <li
                    v-for="line in data.role.no"
                    :key="line"
                  >
                    {{ line }}
                  </li>
                </ul>
              </div>
              <p v-else-if="name === 'retention'">
                {{ t(retentionDays ? 'site.legal.retention' : 'site.legal.retentionDraft', { n: retentionDays ?? data.proposedDays }) }}
              </p>
              <p v-else-if="name === 'alert'">
                <a
                  class="lien"
                  href="/signes-alerte"
                >{{ t('landing.pied.alert') }}</a>
              </p>
              <dl v-else>
                <div
                  v-for="line in lines(name)"
                  :key="line.label"
                >
                  <dt>{{ line.label }}</dt>
                  <dd>{{ line.value ?? t('site.legal.missing') }}</dd>
                </div>
              </dl>
            </template>
          </ContentBlocks>
        </section>
      </div>
    </div>
  </PublicPage>
</template>

<style scoped>
.legal { padding: 1.5rem 1.25rem 4rem; }
nav ol { margin: 0; padding: 0; list-style: none; }
nav a { display: inline-flex; align-items: center; text-decoration: underline; text-underline-offset: 4px; }
.state { margin-top: 1.5rem; padding: .875rem 1rem; background: var(--beurre); border-left: 4px solid var(--action); font-weight: 600; }
.state.ready { background: var(--sauge); }
section { margin-top: 2.75rem; scroll-margin-top: 5.5rem; }
h2 { font-size: 1.75rem; }
h3 { margin-top: 1.25rem; font-size: 1.1875rem; font-weight: 600; }
section > .blocks { margin-top: .875rem; }
section ul { margin-top: .5rem; }
section li { position: relative; margin-top: .5rem; padding-left: 1.25rem; }
section li::before { content: ''; position: absolute; left: 0; top: .6em; width: .5rem; height: .5rem; background: var(--rose); }
dl > div { padding: .75rem 0; border-top: 2px solid var(--rose-clair); }
dt { font-weight: 600; }
dd { margin: 0; white-space: pre-line; }
@media (min-width: 40rem) { .legal { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  .legal { display: grid; grid-template-columns: 20rem minmax(0, 44rem); gap: 5rem; padding: 3.5rem 3.5rem 6rem; }
  .state { margin-top: 0; }
  nav { position: sticky; top: 7rem; align-self: start; }
}
</style>
