<script setup lang="ts">
import '~/assets/css/facade.css'

/** La section de la doula avec un texte court, puis long. Tout est inventé, pour vérifier la mise en page. */
definePageMeta({ validate: route => ['court', 'long'].includes(String(route.params.texte)) })
const { t } = useI18n()
const long = useRoute().params.texte === 'long'
useMaquette(() => t(long ? 'design.index.long' : 'design.index.short'))
const phrase = 'Ceci est un texte fictif. Il sert seulement à voir comment la page se comporte quand quelqu’un écrit beaucoup sur son métier.'
const paragraphe = `${phrase} ${phrase} ${phrase}`
// Son bureau à la place d'un portrait : jamais la photo d'une personne inventée
const fiches = [{
  id: 'maquette',
  firstName: long ? 'Prénom-Composé-Très-Long' : 'Prénom',
  portrait: { file: 'maquette', alt: '', width: 1200, height: 1080 },
  intro: long
    ? `${phrase}

${paragraphe}

${phrase}`
    : 'Je suis un texte fictif, court.',
  path: long
    ? `${paragraphe}

${paragraphe}`
    : 'Parcours fictif.',
  training: long ? `${phrase} ${phrase}` : 'Formation fictive.',
  languages: long ? ['fr', 'en', 'de', 'it', 'es', 'pt', 'ar'] : ['fr'],
  love: long ? paragraphe : 'Phrase fictive.',
}]
</script>

<template>
  <div class="dev-design facade">
    <main>
      <h1 class="cache">
        {{ t('design.mock') }}
      </h1><FacadeDoula :fiches="fiches" />
    </main>
    <DevMock />
  </div>
</template>
