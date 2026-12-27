<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'
import words from '~~/i18n/pages/ecoute.fr.json'

/** Lieux d'écoute, le pays de la mère d'abord. Ce qui parle d'une perte reste fermé : c'est elle qui choisit de le lire. */
const { country, preview = null } = defineProps<{ country: string, preview?: InternalApi['/api/content/listening']['get'] | null }>()
const { localeProperties } = useI18n()
const { data: online } = await useFetch('/api/content/listening', { key: 'listening', immediate: preview === null })
const text = computed(() => ({ ...words, ...(preview ?? online.value)?.page })), review = computed(() => (preview ?? online.value)?.review)
const IDS: Record<string, string> = { FR: 'fr', BE: 'be', CH: 'ch', CA: 'qc' }
const isHers = (id: string) => id === IDS[country]
const countries = computed(() => [...text.value.countries].sort((a, b) => Number(isHers(b.id)) - Number(isHers(a.id))))
</script>

<template>
  <div class="places">
    <component
      :is="isHers(place.id) ? 'div' : 'details'"
      v-for="place in countries"
      :key="place.id"
    >
      <component :is="isHers(place.id) ? 'h3' : 'summary'">
        {{ place.name }}
      </component>
      <ul>
        <li
          v-for="line in place.lines"
          :key="line.number"
        >
          <a
            class="lien"
            :href="`tel:${line.tel}`"
          >{{ line.number }}</a> <span>{{ line.text }}</span>
        </li>
      </ul>
      <details class="loss">
        <summary>{{ text.loss }}<span class="cache">, {{ place.name }}</span></summary>
        <ul>
          <li
            v-for="line in place.loss"
            :key="line.number"
          >
            <a
              class="lien"
              :href="`tel:${line.tel}`"
            >{{ line.number }}</a> <span>{{ line.text }}</span>
          </li>
        </ul>
        <p v-if="place.lossNote">
          {{ place.lossNote }}
        </p>
      </details>
    </component>
    <details>
      <summary>{{ text.other }}</summary>
      <p>{{ text.otherText }}</p>
    </details>
    <p class="small">
      {{ review ? text.reviewed.replace('{name}', review.name).replace('{date}', formatLongDay(review.at, localeProperties.language)) : text.unreviewed }}
    </p>
  </div>
</template>

<style scoped>
.places { display: grid; gap: .5rem; justify-items: stretch; width: 100%; }
h3 { font-size: 1.1875rem; font-weight: 600; }
summary { display: list-item; padding: .5rem 0; min-height: 2.75rem; font-weight: 600; cursor: pointer; }
li { display: grid; padding: .5rem 0; }
li .lien { width: fit-content; font-size: 1.375rem; font-variant-numeric: tabular-nums; }
.loss { padding-left: 1rem; }
.small { font-size: 1rem; }
</style>
