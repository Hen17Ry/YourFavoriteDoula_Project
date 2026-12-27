<script setup lang="ts">
definePageMeta({ access: 'admin' })
const id = useRoute().params.id as string
</script>

<template>
  <ContentPreview :id="id" />
</template>
