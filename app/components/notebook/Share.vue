<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { formatDate } from '#shared/utils/zones'

/** Privé par défaut. Elle voit à qui, depuis quand, et arrête d'un geste. */
const { kind, id, share, zone } = defineProps<{ zone: string, kind: 'plan' | 'visit', id: string, share: { doula: { id: string, firstName: string } | null, since: string | null } }>()
const emit = defineEmits<{ changed: [] }>()
const paused = usePaused()
const { pending, problem, minutes, send } = useAuthRequest()
const isAsking = ref(false), status = ref('')
const title = useTemplateRef('title')
const say = (words: string) => words.replaceAll('{doula}', share.doula?.firstName ?? '')
async function change(on: boolean) {
  status.value = ''
  if (!await send('/api/mother/notebook/share', { kind, id, doulaId: share.doula!.id, on }, 'PUT')) return
  isAsking.value = false
  status.value = say(on ? text.share.started : text.share.stopped)
  emit('changed')
  await nextTick()
  title.value?.focus()
}
</script>

<template>
  <section>
    <h2
      ref="title"
      tabindex="-1"
    >
      {{ text.share.title }}
    </h2>
    <p role="status">
      {{ status }}
    </p>
    <template v-if="!share.doula">
      <p>{{ text.share.none }}</p>
    </template>
    <template v-else-if="share.since">
      <p>{{ say(text.share.on).replace('{date}', formatDate(Date.parse(share.since), zone)) }}</p>
      <button
        class="lien"
        type="button"
        :aria-disabled="pending"
        @click="change(false)"
      >
        {{ text.share.stop }}
      </button>
    </template>
    <template v-else>
      <p>{{ say(text.share.off) }}</p>
      <button
        v-if="!isAsking && !paused"
        class="lien"
        type="button"
        @click="isAsking = true"
      >
        {{ say(text.share.start) }}
      </button>
      <form
        v-else-if="isAsking"
        @submit.prevent="change(true)"
      >
        <p>{{ say(text.share.what) }}</p>
        <AccountActions
          :label="text.share.confirm"
          :pending="pending"
          @cancel="isAsking = false"
        />
      </form>
    </template>
    <p
      v-if="problem === 'changed'"
      class="notice"
      role="alert"
    >
      {{ text.share.changed }}
    </p>
    <AccountNotice
      v-else
      :problem="problem"
      :minutes="minutes"
    />
  </section>
</template>

<style scoped>
section, form { display: grid; justify-items: start; gap: .5rem; }
h2 { font-size: 1.375rem; }
h2:focus { outline: none; }
[role=status] { font-weight: 600; }
[role=status]:empty { display: none; }
</style>
