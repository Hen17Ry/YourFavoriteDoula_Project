<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

/** Doula inquiète : la marche à suivre, puis un bouton qui prévient l'administrateur sans rien transmettre. */
const { asked, zone } = defineProps<{ asked: string | null, zone: string }>()
const emit = defineEmits<{ done: [] }>()
const { t } = useI18n()
const steps = getContent('helpProcedure').value ?? []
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
        v-for="step in steps"
        :key="step"
      >
        {{ step }}
      </li>
    </ol>
    <ContentMark
      of="helpProcedure"
      tag="p"
    />
    <p class="text">
      {{ asked ? t('doula.help.waiting', { when: formatMoment(Date.parse(asked), zone) }) : t('doula.help.text') }}
    </p>
    <button
      v-if="!asked"
      class="btn"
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
.text { margin: .75rem 0; }
.btn { display: flex; }
.lien { margin-bottom: 1rem; }
</style>
