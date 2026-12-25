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
.zone { display: flex; flex-wrap: wrap; align-items: center; gap: 0 1.25rem; }
.zone .field { width: 100%; margin-top: .5rem; }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-size: 1.375rem; font-weight: 600; outline: none; }
label { position: relative; cursor: pointer; }
/* Le vrai bouton radio couvre toute la fenêtre : clavier, doigt et lecteur d'écran s'en servent */
input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
/* Chaque jour est une fenêtre de la façade ; celle qu'on choisit s'allume en prune */
.days { display: flex; gap: .625rem; margin: .5rem -1.25rem 0; padding: .375rem 1.25rem 1rem; overflow-x: auto; scroll-snap-type: x proximity; scroll-padding-inline: 1.25rem; }
.day { flex: none; scroll-snap-align: start; }
.day > span { display: grid; place-content: center; min-width: 5.25rem; min-height: 5.25rem; padding: .5rem .625rem; text-align: center; line-height: 1.25; background: linear-gradient(var(--aube), var(--craie)); border: 2px solid var(--action); border-bottom: 0; border-radius: 50% 50% 0 0 / .9rem .9rem 0 0; box-shadow: 0 6px 0 var(--rose); }
.day strong { font-size: 1.1875rem; white-space: nowrap; }
.hours { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.75rem, 1fr)); gap: .625rem; margin-top: .75rem; }
.hours p { grid-column: 1 / -1; margin-bottom: -.25rem; }
.hour > span { display: grid; place-content: center; min-height: 3.25rem; padding: .25rem .5rem; font-weight: 600; text-align: center; background: var(--craie); border: 2px solid var(--action); border-radius: 2px; }
label:hover > span { background: var(--rose-peche); }
input:checked + span { background: var(--action); color: var(--craie); }
input:focus-visible + span { outline: 3px solid var(--encre); outline-offset: 3px; }
/* Selon la place du choix, pas celle de l'écran : dans une fenêtre étroite, les jours défilent, et l'heure reste visible */
@container (min-width: 36rem) { .days { flex-wrap: wrap; margin-inline: 0; padding-inline: 0; row-gap: 1.125rem; overflow: visible; } }
</style>
