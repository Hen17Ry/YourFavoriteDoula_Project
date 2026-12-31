<script setup lang="ts">
import type { Track } from 'livekit-client'

const { track } = defineProps<{ track: Track }>()
const audio = useTemplateRef('audio')
watch([() => track, audio], ([next, element], [previous]) => {
  if (previous && element) previous.detach(element)
  if (element) next.attach(element)
}, { flush: 'post' })
onMounted(() => audio.value && track.attach(audio.value))
onBeforeUnmount(() => audio.value && track.detach(audio.value))
</script>

<template>
  <audio
    ref="audio"
    autoplay
  />
</template>
