<script setup lang="ts">
import { formatTime, getZoneCity } from '#shared/utils/zones'

/** Un jour, puis une heure, à l'heure de la personne. Les premières heures libres sont déjà montrées. */
const { slots } = defineProps<{ slots: string[] }>()
const slot = defineModel<string>('slot', { required: true })
const zone = defineModel<string>('zone', { required: true })

const { t, localeProperties } = useI18n()
const { list } = useZones()
const id = useId()
const days = computed(() => groupSlots(slots, zone.value, localeProperties.value.language!))
const chosen = ref('')
// L'heure choisie garde son jour, même si le changement de ville la fait passer au lendemain
const day = computed(() => days.value.find(({ slots: list }) => list.some(({ value }) => value === slot.value)) ?? days.value.find(({ id }) => id === chosen.value) ?? days.value[0])
function pickDay(next: string) {
  chosen.value = next
  slot.value = ''
}

const editing = ref(false)
const select = useTemplateRef('select')
async function editZone() {
  editing.value = true
  await nextTick()
  select.value?.focus()
}

// L'heure qu'il est là-bas : le moyen le plus sûr de voir qu'on s'est trompé de ville
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(() => now.value = Date.now(), 15_000)
})
onBeforeUnmount(() => clearInterval(timer))

const first = useTemplateRef('first')
defineExpose({ focus: () => first.value?.focus() })
</script>

<template>
  <div class="picker">
    <div class="zone">
      <p>{{ t('site.booking.zone', { city: getZoneCity(zone), time: formatTime(now, zone) }) }}</p>
      <button
        v-if="!editing"
        class="lien"
        type="button"
        @click="editZone"
      >
        {{ t('site.booking.zoneChange') }}
      </button>
      <div
        v-else
        class="field"
      >
        <label :for="`${id}-zone`">{{ t('site.booking.zoneLabel') }}</label>
        <select
          :id="`${id}-zone`"
          ref="select"
          v-model="zone"
        >
          <option
            v-for="item in list(zone)"
            :key="item.id"
            :value="item.id"
          >
            {{ item.name }}
          </option>
        </select>
      </div>
    </div>
    <fieldset>
      <legend
        ref="first"
        tabindex="-1"
      >
        {{ t('site.booking.day') }}
      </legend>
      <div class="days">
        <label
          v-for="item in days"
          :key="item.id"
          class="day"
        >
          <input
            type="radio"
            :name="`${id}-day`"
            :value="item.id"
            :checked="item.id === day?.id"
            :aria-label="item.name"
            @change="pickDay(item.id)"
          >
          <span aria-hidden="true"><span>{{ item.weekday }}</span><strong>{{ item.date }}</strong></span>
        </label>
      </div>
    </fieldset>
    <fieldset v-if="day">
      <legend>{{ t('site.booking.hour') }}<span class="cache">, {{ day.name }}</span></legend>
      <div
        v-for="period in PERIODS.filter(name => day!.slots.some(item => item.period === name))"
        :key="period"
        class="hours"
        role="group"
        :aria-labelledby="`${id}-${period}`"
      >
        <p :id="`${id}-${period}`">
          {{ t(`site.booking.periods.${period}`) }}
        </p>
        <label
          v-for="item in day.slots.filter(item => item.period === period)"
          :key="item.value"
          class="hour"
        >
          <input
            v-model="slot"
            type="radio"
            :name="`${id}-hour`"
            :value="item.value"
          >
          <span>{{ item.label }}</span>
        </label>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.picker { display: grid; gap: 1.5rem; container-type: inline-size; }
.zone { display: flex; flex-wrap: wrap; align-items: center; gap: 0 1rem; }
.zone .field { width: 100%; margin-top: .5rem; }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-size: 1.125rem; font-weight: 600; outline: none; }
label { position: relative; cursor: pointer; }
/* Le vrai bouton radio couvre toute la case : clavier, doigt et lecteur d'écran s'en servent */
input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.days { display: flex; gap: .5rem; margin: .5rem -1.125rem 0; padding: .375rem 1.125rem .75rem; overflow-x: auto; scroll-snap-type: x proximity; scroll-padding-inline: 1.125rem; }
.day { flex: none; scroll-snap-align: start; }
label > span { display: grid; place-content: center; text-align: center; line-height: 1.25; background: var(--craie, #fff); border: 1.5px solid var(--bord-doux, #cdbfd2); border-radius: 13px; }
.day > span { min-width: 5rem; min-height: 4.25rem; padding: .5rem .625rem; }
.day > span > span { font-size: .875rem; }
.day strong { font-size: 1.0625rem; font-weight: 600; white-space: nowrap; }
.hours { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr)); gap: .5rem; margin-top: .625rem; }
.hours p { grid-column: 1 / -1; font-size: .9375rem; color: var(--gris, var(--prune)); }
.hour > span { min-height: 2.875rem; padding: .25rem .5rem; font-weight: 500; font-variant-numeric: tabular-nums; }
label:hover > span { border-color: var(--encre); }
input:checked + span { background: var(--action); border-color: var(--action); color: var(--craie, #fff); }
input:focus-visible + span { outline: 3px solid var(--encre); outline-offset: 2px; }
/* Selon la place du choix, pas celle de l'écran : dans une colonne étroite, les jours défilent, et l'heure reste visible */
@container (min-width: 36rem) { .days { flex-wrap: wrap; margin-inline: 0; padding-inline: 0; overflow: visible; } }
</style>
