<script setup lang="ts">
import contents from '~~/i18n/pages/contenus.fr.json'
import text from '~~/i18n/pages/editeur.fr.json'

/** « Avant de publier » : la même liste que « pnpm check:publication », rangée par personne qui doit agir. */
definePageMeta({ access: 'admin' })
const { data, error } = await useFetch('/api/admin/publication')
const report = useKept(data, error)
type Task = typeof report.value.tasks[number]
const WHO = ['admin', 'health', 'legal', 'doula'] as const
const left = computed(() => report.value.tasks.filter(({ blocks }) => blocks).length)
const sentence = computed(() => text.publication.left.split(' | ')[Math.min(left.value, 2)]!.replace('{n}', String(left.value)))
/** Les 27 semaines tiennent sur une ligne : ouvertes seulement si on le demande. */
const groups = computed(() => WHO.map((who) => {
  const tasks = report.value.tasks.filter(task => task.who === who)
  return { who, isEmpty: !tasks.length, count: tasks.filter(({ blocks }) => blocks).length, parts: [
    { key: 'modules', title: text.publication.modules, tasks: tasks.filter(({ group }) => group === 'modules') },
    { key: 'weekly', title: text.publication.weekly, tasks: tasks.filter(({ group }) => group === 'weekly') },
    { key: 'others', title: '', tasks: tasks.filter(({ group }) => group === null) },
  ].filter(part => part.tasks.length) }
}))
const share = ({ done, total }: { done: number, total: number }) => text.publication.online.replace('{done}', String(done)).replace('{total}', String(total))
const keyOf = (task: Task) => `${task.name}${task.detail}`
</script>

<template>
  <AdminPage
    :title="text.publication.title"
    :lead="text.publication.lead"
  >
    <template #before>
      <p class="left">
        {{ report.isReady ? text.publication.ready : sentence }}
      </p>
    </template>
    <section
      class="big"
      aria-labelledby="big"
    >
      <h2 id="big">
        {{ text.publication.big }}
      </h2>
      <dl>
        <div
          v-for="key in (['modules', 'weekly'] as const)"
          :key="key"
        >
          <dt>{{ text.publication[key] }}</dt>
          <dd>{{ share(report.progress[key]) }}</dd>
          <!-- Une vitre par texte : on voit ce qui est allumé -->
          <dd
            class="panes"
            aria-hidden="true"
          >
            <i
              v-for="n in report.progress[key].total"
              :key="n"
              :class="{ lit: n <= report.progress[key].done }"
            />
          </dd>
        </div>
      </dl>
    </section>
    <AccountPanel
      v-for="{ who, isEmpty, count, parts } in groups"
      :key="who"
      :title="`${contents.tasks.who[who]} (${count})`"
    >
      <p class="about">
        {{ isEmpty ? text.publication.nothing : text.publication.whoText[who] }}
      </p>
      <component
        :is="part.title ? 'details' : 'div'"
        v-for="part in parts"
        :key="part.key"
      >
        <summary v-if="part.title">
          {{ part.title }} ({{ part.tasks.length }})
        </summary>
        <ul>
          <li
            v-for="task in part.tasks"
            :key="keyOf(task)"
          >
            <strong>{{ task.name }}</strong>
            <span><b v-if="!task.blocks">{{ text.publication.reminder }}. </b>{{ task.detail }}</span>
            <NuxtLink
              v-if="task.href"
              class="lien"
              :to="task.href"
              :aria-label="`${text.publication.write} : ${task.name}`"
            >{{ text.publication.write }}</NuxtLink>
          </li>
        </ul>
      </component>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.left { margin-top: 1rem; font-size: 1.375rem; font-weight: 600; }
.big { padding: 1.5rem 1.25rem; background: var(--lilas); }
.big h2 { font-size: 1.5rem; }
dl { display: grid; gap: 1.25rem; margin: 1rem 0 0; }
dt { font-weight: 600; }
dd { margin: 0; }
.panes { display: flex; flex-wrap: wrap; gap: .375rem; max-width: none; margin-top: .5rem; }
.panes i { width: 1.25rem; height: 1.75rem; background: var(--craie); border: 2px solid var(--action); border-radius: 50% 50% 0 0 / .4rem .4rem 0 0; }
.panes .lit { background: var(--rose); }
.about { margin: .375rem 0 .75rem; }
summary { min-height: 2.75rem; padding: .625rem 0; border-top: 2px solid var(--rose-clair); font-weight: 600; cursor: pointer; }
ul { padding-bottom: .75rem; }
li { display: grid; grid-template-columns: 1fr auto; gap: 0 1rem; align-items: center; padding: .5rem 0; border-top: 2px solid var(--rose-clair); }
li strong { font-weight: 600; }
li span { grid-column: 1; overflow-wrap: anywhere; }
li .lien { grid-area: 1 / 2 / span 2; }
@media (min-width: 48rem) { .big { padding: 2rem; } }
@media (min-width: 75rem) { dl { grid-template-columns: auto 1fr; gap: 4rem; } }
</style>
