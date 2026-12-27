/** Même règle que le serveur : seulement ce qu'un téléphone compose. */
export const isPhone = (value: string) => /^\+?[\d\s().-]*$/.test(value.trim())
