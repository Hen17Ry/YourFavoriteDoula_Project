<script setup lang="ts">
/** Sommaire à gauche d'une longue liste ou d'un éditeur ; une bande qui glisse sur téléphone. De vrais liens. */
type Item = { to: string | { query: Record<string, string | undefined> }, label: string, detail?: string, icon?: string, done?: boolean, current?: boolean }
const { items } = defineProps<{ label: string, items: Item[] }>()
defineEmits<{ go: [] }>()
const list = useTemplateRef<HTMLElement>('list')
// Sur téléphone, l'entrée ouverte est amenée sous les yeux
onMounted(() => {
  const box = list.value, on = box?.querySelector<HTMLElement>('.on')
  if (!box || !on) return
  box.scrollLeft = on.offsetLeft - box.offsetLeft - 16
  box.scrollTop = Math.max(0, on.offsetTop - box.offsetTop - 80)
})
</script>

<template>
  <nav
    ref="list"
    class="side"
    :aria-label="label"
  >
    <NuxtLink
      v-for="item in items"
      :key="item.label"
      :to="item.to"
      :class="{ on: item.current }"
      :aria-current="item.current ? 'page' : undefined"
      @click="$emit('go')"
    >
      <span
        v-if="item.icon"
        class="icon"
        :class="`icon-${item.icon}`"
        aria-hidden="true"
      />
      <span class="name">{{ item.label }}<span
        v-if="item.detail"
        class="s"
      >{{ item.detail }}</span></span>
    </NuxtLink>
  </nav>
</template>

<style scoped>
.side { position: relative; display: flex; gap: .25rem; min-width: 0; padding-bottom: .25rem; overflow-x: auto; }
a { display: flex; align-items: center; gap: .625rem; flex: none; max-width: 15rem; min-height: 2.75rem; padding: .375rem .75rem; color: var(--gris); font-weight: 500; line-height: 1.35; text-decoration: none; border-radius: 12px; outline-offset: -3px !important; }
a:hover { color: var(--encre); background: var(--survol); }
.on, .on:hover { color: var(--encre); font-weight: 600; background: var(--voile); }
.name { min-width: 0; }
.name .s { display: block; font-size: .8125rem; font-weight: 400; color: var(--gris); }
.icon { flex: none; width: 1.125rem; height: 1.125rem; }
@media (max-width: 63.99rem) { .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
@media (min-width: 64rem) { .side { display: grid; align-content: start; overflow: visible; } a { max-width: none; } }
</style>
