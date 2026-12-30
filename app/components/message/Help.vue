<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

/** Doula inquiète : la marche à suivre, puis un bouton qui prévient l'administrateur sans rien transmettre. */
const { asked, zone } = defineProps<{ asked: string | null, zone: string }>()
const emit = defineEmits<{ done: [] }>()
const { t } = useI18n()
const { data } = useFetch('/api/doula/texts', { key: 'doula-texts' })
const { pending, problem, minutes, send } = useAuthRequest()
const status = ref('')
async function ask() {
  if (!await send('/api/doula/help')) return
  status.value = t('doula.help.asked')
  emit('done')
}
</script>

<template>
  <AccountPanel
    :title="t('doula.help.title')"
    :status="status"
  >
    <ol>
      <li
        v-for="step in data?.helpProcedure"
        :key="step"
      >
        {{ step }}
      </li>
    </ol>
    <p class="text">
      {{ asked ? t('doula.help.waiting', { when: formatMoment(Date.parse(asked), zone) }) : t('doula.help.text') }}
    </p>
    <button
      v-if="!asked"
      class="btn line"
      type="button"
      :aria-disabled="pending"
      @click="ask"
    >
      {{ t('doula.help.ask') }}
    </button>
    <p v-else>
      {{ t('doula.help.notNow') }}
    </p>
    <a
      class="lien"
      href="/signes-alerte"
    >{{ t('messages.urgentLink') }}</a>
    <AccountNotice
      :problem="problem"
      :minutes="minutes"
    />
  </AccountPanel>
</template>

<style scoped>
ol { display: grid; gap: .625rem; margin: .75rem 0; list-style: decimal; padding-left: 1.5rem; }
li::marker { font-weight: 600; }
.text { margin: .75rem 0; color: var(--gris); }
.btn { display: flex; width: fit-content; }
.lien { margin-top: .5rem; }
</style>
