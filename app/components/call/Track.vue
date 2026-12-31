<script setup lang="ts">
import type { Track } from 'livekit-client'

/** Une image de l'appel. Le son passe par un élément à part : CallSounds. */
const { track, mirror = false, fit = 'cover' } = defineProps<{ track: Track, mirror?: boolean, fit?: 'cover' | 'contain' }>()
const video = useTemplateRef('video')
let current: Track | undefined
const detach = () => video.value && current?.detach(video.value)
watch([() => track, video], () => {
  detach()
  current = track
  if (video.value) track.attach(video.value)
}, { flush: 'post' })
onMounted(() => {
  current = track
  if (video.value) track.attach(video.value)
})
onBeforeUnmount(detach)
</script>

<template>
  <video
    ref="video"
    :class="{ mirror }"
    :style="{ objectFit: fit }"
    autoplay
    playsinline
    muted
    aria-hidden="true"
  />
</template>

<style scoped>
video { position: absolute; inset: 0; width: 100%; height: 100%; }
/* Se voir comme dans un miroir. Les autres voient l'image à l'endroit. */
.mirror { transform: scaleX(-1); }
</style>
