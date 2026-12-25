<script setup lang="ts">
import '~/assets/css/facade.css'

/** La section de la doula avec un texte court, puis long. Tout est inventé, pour vérifier la mise en page. */
definePageMeta({ validate: route => ['court', 'long'].includes(String(route.params.texte)) })
const { t } = useI18n()
const long = useRoute().params.texte === 'long'
useMaquette(() => t(long ? 'design.index.long' : 'design.index.short'))
const phrase = 'Ceci est un texte fictif. Il sert seulement à voir comment la page se comporte quand quelqu’un écrit beaucoup sur son métier.'
const paragraphe = `${phrase} ${phrase} ${phrase}`
const fiche = {
  portrait: null,
  name: long ? 'Prénom-Composé Nom-De-Famille-Très-Long' : 'Prénom Nom',
  intro: long ? `${phrase}\n\n${paragraphe}\n\n${phrase}` : 'Je suis un texte fictif, court.',
  path: long ? `${paragraphe}\n\n${paragraphe}` : 'Parcours fictif.',
  training: long ? `${phrase} ${phrase}` : 'Formation fictive.',
}
</script>

<template>
  <div class="dev-design facade">
    <main>
      <h1 class="cache">
        {{ t('design.mock') }}
      </h1><FacadeDoula :fiche="fiche" />
    </main>
    <DevMock />
  </div>
</template>
