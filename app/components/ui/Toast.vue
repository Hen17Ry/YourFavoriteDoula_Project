<script setup lang="ts">
const { toast } = useToast()
</script>

<template>
  <div
    class="toast"
    role="status"
  >
    <p
      v-if="toast"
      :key="toast.id"
    >
      <span
        class="icon icon-check"
        aria-hidden="true"
      />{{ toast.text }}
    </p>
  </div>
</template>

<style scoped>
.toast { position: fixed; z-index: 20; inset: auto 0 calc(5.75rem + env(safe-area-inset-bottom)); display: grid; justify-items: center; padding-inline: 1rem; pointer-events: none; }
p { display: flex; align-items: center; gap: .625rem; padding: .75rem 1.125rem; border-radius: 13px; background: var(--action); color: var(--craie); font-weight: 500; animation: venir .2s ease-out; }
.icon { width: 1.25rem; height: 1.25rem; }
@keyframes venir { from { opacity: 0; transform: translateY(.5rem); } }
@media (min-width: 48rem) { .toast { bottom: 1.75rem; } }
@media (prefers-reduced-motion: reduce) { p { animation: none; } }
</style>
