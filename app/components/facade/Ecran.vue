<script setup lang="ts">
/** Trois écrans de l'application. Même composant sur la landing page et en plein écran. */
defineProps<{ nom: 'programme' | 'plan' | 'questions' }>()
const { t } = useI18n()
const s = (cle: string) => t(`landing.appli.screen.${cle}`)
const delay = getContent('answerDelay').value
const plan = ['meals', 'visits', 'nights', 'people'] as const
const nav = ['today', 'program', 'plans', 'messages'] as const
const actif = { programme: 'program', plan: 'plans', questions: 'messages' } as const
</script>

<template>
  <div
    class="ecran"
    :class="`ecran-${nom}`"
  >
    <div
      v-if="nom === 'programme'"
      class="corps"
    >
      <p>{{ s('week') }}</p>
      <h2>{{ s('title') }}</h2>
      <div class="lecture">
        <span
          class="onde"
          aria-hidden="true"
        />
        <p>{{ s('left') }}</p>
        <a
          class="btn"
          href="#"
        >{{ s('resume') }}</a>
      </div>
      <ul>
        <li><a href="#"><strong>{{ s('video') }}</strong><span>{{ s('done') }}</span></a></li>
        <li><a href="#"><strong>{{ s('sheet') }}</strong></a></li>
      </ul>
      <p class="suivante">
        {{ s('next') }}
      </p>
    </div>
    <div
      v-else-if="nom === 'plan'"
      class="corps"
    >
      <h2>{{ s('plan') }}</h2>
      <p>{{ s('saved') }}</p>
      <ul>
        <li
          v-for="cle in plan"
          :key="cle"
          :class="{ vide: cle === 'people' }"
        >
          <a href="#"><strong>{{ s(cle) }}</strong><span>{{ s(`${cle}Text`) }}</span></a>
        </li>
      </ul>
      <a
        class="btn"
        href="#"
      >{{ s('print') }}</a>
    </div>
    <div
      v-else
      class="corps"
    >
      <h2>{{ s('talk') }}</h2>
      <p v-if="delay">
        {{ t('landing.appli.screen.delay', { delay }) }} <ContentMark of="answerDelay" />
      </p>
      <div class="fil">
        <p class="moi">
          {{ s('msg1') }} <small>{{ s('time1') }}</small>
        </p>
        <p>{{ s('msg2') }} <small>{{ s('time2') }}</small></p>
        <p class="moi">
          {{ s('msg3') }}
        </p>
      </div>
      <p class="urgence">
        {{ s('urgent') }} <a href="#">{{ s('alert') }}</a>
      </p>
      <a
        class="champ"
        href="#"
      >{{ s('write') }}</a>
    </div>
    <nav :aria-label="t('landing.nav.label')">
      <a
        v-for="item in nav"
        :key="item"
        href="#"
        :aria-current="item === actif[nom] ? 'page' : undefined"
      ><span
        class="icon"
        :class="`icon-${item}`"
        aria-hidden="true"
      />{{ t(`landing.nav.${item}`) }}</a>
    </nav>
  </div>
</template>

<style scoped>
.ecran { display: grid; grid-template-rows: 1fr auto; background: var(--craie); color: var(--encre); }
.corps { display: flex; flex-direction: column; padding: 2.5rem 1.5rem 1.25rem; }
h2 { font-size: 2.125rem; }
ul { margin-top: 1.25rem; }
li { border-bottom: 2px solid var(--rose-clair); }
li a { display: block; padding: .8125rem 0; }
strong { display: block; font-size: 1.125rem; font-weight: 600; }
.btn { width: 100%; }
.ecran-programme { background: linear-gradient(var(--rose-peche) 22.5rem, var(--craie) 0); }
.ecran-programme ul { margin-top: 2.25rem; }
.lecture { margin-top: 1.25rem; padding: 1.5rem 1.25rem; background: var(--beurre); }
.lecture .btn { margin-top: 1rem; }
.onde { display: block; height: 4rem; margin-bottom: .75rem; background: linear-gradient(90deg, var(--prune) 62%, var(--lilas-profond) 0); mask: repeating-linear-gradient(90deg, #000 0 4px, transparent 0 10px); clip-path: polygon(0 40%, 6% 20%, 12% 35%, 18% 5%, 26% 30%, 32% 10%, 40% 38%, 48% 0, 56% 25%, 62% 8%, 70% 36%, 78% 14%, 86% 32%, 94% 18%, 100% 40%, 100% 60%, 94% 82%, 86% 68%, 78% 86%, 70% 64%, 62% 92%, 56% 75%, 48% 100%, 40% 62%, 32% 90%, 26% 70%, 18% 95%, 12% 65%, 6% 80%, 0 60%); }
.ecran-programme li a { display: flex; justify-content: space-between; }
.suivante { margin-top: auto; }
.ecran-plan { background: linear-gradient(var(--rose-clair) 9rem, var(--craie) 0); }
.ecran-plan ul { margin-top: 2rem; }
.ecran-plan .btn { margin-top: auto; }
.vide a { margin-block: .75rem; padding: .75rem 1rem; border: 2px dashed var(--prune-clair); }
.ecran-questions { background: var(--aube); }
.fil { display: grid; gap: .75rem; margin-top: 1.25rem; }
.fil p { justify-self: start; max-width: 88%; padding: .75rem 1rem; background: var(--rose-clair); border-radius: 6px 24px 24px 24px; }
.fil .moi { justify-self: end; background: var(--beurre); border-radius: 24px 24px 6px 24px; }
.fil small { display: block; font-size: 1rem; }
.urgence { margin-top: auto; font-size: 1rem; }
.urgence a { display: inline-flex; align-items: center; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.champ { display: flex; align-items: center; margin-top: .5rem; padding: .75rem 1rem; background: var(--craie); border: 2px solid var(--prune); min-height: 3.25rem; }
nav { display: grid; grid-template-columns: repeat(4, 1fr); background: var(--craie); border-top: 4px solid var(--rose-clair); }
nav a { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .125rem; min-height: 4rem; font-size: .875rem; font-weight: 500; outline-offset: -4px; }
nav a[aria-current] { background: var(--rose-clair); font-weight: 600; }
</style>
