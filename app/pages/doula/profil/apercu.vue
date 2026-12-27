<script setup lang="ts">
definePageMeta({ access: 'doula' })
const { data, error } = await useFetch('/api/doula/profile')
const profile = useKept(data, error)
</script>

<template>
  <ContentPreview :id="profile.id" />
</template>
