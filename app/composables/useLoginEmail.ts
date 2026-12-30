// Hors de `useState` : Nuxt peut écrire cet état dans le navigateur quand il recharge une page. Cette
// valeur n'est écrite que par un geste dans le navigateur, jamais côté serveur, où elle serait partagée.
const email = shallowRef('')

/** Adresse en cours de connexion, gardée en mémoire seulement : ni dans le navigateur, ni dans l'URL. */
export const useLoginEmail = () => email

/** Compte en cours de création : gardé en mémoire pour renvoyer l'e-mail, avec la même saisie. */
export interface SignupDetails { firstName: string, email: string, timezone: string, terms: true, website: string }
const signup = shallowRef<SignupDetails | null>(null)
export const useSignup = () => signup

/** Heure gardée pendant qu'elle confirme son adresse. `body` : la même demande, pour renvoyer l'e-mail. */
export interface HeldCall { body: Record<string, unknown>, until: string, when: string }
const held = shallowRef<HeldCall | null>(null)
export const useHeldCall = () => held
