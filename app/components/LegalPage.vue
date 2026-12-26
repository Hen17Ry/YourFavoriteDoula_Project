<script setup lang="ts">
import type { ContentKey } from '~/composables/useContent'
import { getContentStatus } from '#shared/utils/content'

/** Mentions légales, confidentialité, conditions de vente et charte. Les textes sont dans i18n/pages/. */
type Block = string | { list: string[] } | { contents: (ContentKey | 'contactEmail')[] } | { prices: true } | { role: true } | { retention: true } | { alert: true }
interface Text { title: string, description: string, lead: string, sections: { title: string, body: Block[] }[] }
const { text, review } = defineProps<{ text: unknown, review: ContentKey }>()

const { t, localeProperties } = useI18n()
const { title, description, lead, sections } = text as Text
usePublicPage({ title: () => `${title} · ${t('home.title')}`, description: () => description })

const entry = getContent(review)
const ready = getContentStatus(entry) === 'ready'
const language = computed(() => localeProperties.value.language)
const date = ready ? new Intl.DateTimeFormat(language.value, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(entry.reviewedOn!)) : ''
const role = getContent('doulaRole').value
const retention = getContent('callRetentionDays')
const { contact, retentionDays, prices } = useSite()
const anchor = (index: number) => `partie-${index + 1}`
</script>

<template>
  <PublicPage
    :title="title"
    :lead="lead"
  >
    <div class="legal">
      <nav :aria-label="title">
        <ol>
          <li
            v-for="(section, index) in sections"
            :key="section.title"
          >
            <a :href="`#${anchor(index)}`">{{ section.title }}</a>
          </li>
        </ol>
      </nav>
      <div class="text">
        <p
          class="state"
          :class="{ ready }"
        >
          {{ ready ? t('site.legal.updated', { name: entry.reviewedBy, date }) : t('site.legal.draft') }}
        </p>
        <section
          v-for="(section, index) in sections"
          :id="anchor(index)"
          :key="section.title"
        >
          <h2>{{ section.title }}</h2>
          <template
            v-for="(block, n) in section.body"
            :key="n"
          >
            <p v-if="typeof block === 'string'">
              {{ block }}
            </p>
            <ul v-else-if="'list' in block">
              <li
                v-for="line in block.list"
                :key="line"
              >
                {{ line }}
              </li>
            </ul>
            <dl v-else-if="'contents' in block">
              <div
                v-for="key in block.contents"
                :key="key"
              >
                <dt>{{ key === 'contactEmail' ? t('site.legal.contact') : getContent(key).label }}</dt>
                <dd>{{ (key === 'contactEmail' ? contact : getContent(key).value) ?? t('site.legal.missing') }}</dd>
              </div>
            </dl>
            <ul v-else-if="'prices' in block">
              <li v-if="prices.group">
                {{ t('site.legal.group', { price: formatPrice(prices.group, language) }) }}
              </li>
              <li v-if="prices.solo">
                {{ t('site.legal.solo', { price: formatPrice(prices.solo, language) }) }}
              </li>
            </ul>
            <template v-else-if="'role' in block && role">
              <h3>{{ t('site.legal.does') }}</h3>
              <ul>
                <li
                  v-for="line in role.yes"
                  :key="line"
                >
                  {{ line }}
                </li>
              </ul>
              <h3>{{ t('site.legal.doesNot') }}</h3>
              <ul>
                <li
                  v-for="line in role.no"
                  :key="line"
                >
                  {{ line }}
                </li>
              </ul>
            </template>
            <p v-else-if="'retention' in block">
              {{ t(retentionDays ? 'site.legal.retention' : 'site.legal.retentionDraft', { n: retentionDays ?? retention.value! }) }}
            </p>
            <a
              v-else-if="'alert' in block"
              class="lien"
              href="/signes-alerte"
            >{{ t('landing.pied.alert') }}</a>
          </template>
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
section p, section ul, dl { margin-top: .875rem; }
section li { position: relative; margin-top: .5rem; padding-left: 1.25rem; }
section li::before { content: ''; position: absolute; left: 0; top: .6em; width: .5rem; height: .5rem; background: var(--rose); }
dl > div { padding: .75rem 0; border-top: 2px solid var(--rose-clair); }
dt { font-weight: 600; }
dd { margin: 0; }
@media (min-width: 40rem) { .legal { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  .legal { display: grid; grid-template-columns: 20rem minmax(0, 44rem); gap: 5rem; padding: 3.5rem 3.5rem 6rem; }
  .state { margin-top: 0; }
  nav { position: sticky; top: 7rem; align-self: start; }
}
</style>
