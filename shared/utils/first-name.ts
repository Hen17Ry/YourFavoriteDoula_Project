/**
 * Ni chiffre, ni point, ni barre : le prénom est recopié dans un e-mail, il ne doit pas pouvoir contenir une adresse.
 * Arrive dans les pages : pas de Zod. Le serveur contrôle avec `firstNameSchema`, qui suit cette même règle.
 */
export const isFirstName = (value: string) => value.trim().length <= 50 && /^\p{L}[\p{L}\p{M}'’ -]*$/u.test(value.trim())
