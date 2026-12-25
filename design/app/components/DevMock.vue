<template>
  <aside class="mock">
    <span>{{ $t('design.mock') }}</span>
    <NuxtLink to="/dev/design">{{ $t('design.index.back') }}</NuxtLink>
  </aside>
</template>

<style scoped>
.mock { position: relative; z-index: 9; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 1rem; padding: .5rem 1.5rem; font-size: .875rem; background: var(--encre); color: #fff; }
.mock a { display: inline-flex; align-items: center; min-height: 1.75rem; text-decoration: underline; text-underline-offset: 3px; --focus: #fff; }
</style>
