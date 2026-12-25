// Hors de `useState` : Nuxt peut écrire cet état dans le navigateur quand il recharge une page. Cette
// valeur n'est écrite que par un geste dans le navigateur, jamais côté serveur, où elle serait partagée.
const email = shallowRef('')

/** Adresse en cours de connexion, gardée en mémoire seulement : ni dans le navigateur, ni dans l'URL. */
export const useLoginEmail = () => email
