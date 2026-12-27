<script setup lang="ts">
definePageMeta({ access: 'reviewer' })
const id = useRoute().params.id as string
</script>

<template>
  <ContentPreview :id="id" />
</template>
