/** Un filtre gardé dans l'adresse : « Retour » et un favori le retrouvent. Des mots de liste ou des numéros, jamais un prénom ni un e-mail. */
export function useFilter<T extends string>(name: string, accept: readonly T[] | RegExp, fallback: T | '' = '') {
  const route = useRoute(), router = useRouter()
  const isKnown = (value: unknown): value is T => typeof value === 'string' && (accept instanceof RegExp ? accept.test(value) : (accept as readonly string[]).includes(value))
  return computed<T | ''>({
    get: () => isKnown(route.query[name]) ? route.query[name] : fallback,
    // Un nouveau filtre repart de la première page
    set: value => void router.replace({ query: { ...route.query, page: undefined, [name]: value === fallback ? undefined : value } }),
  })
}

/** La page d'une longue liste, dans l'adresse elle aussi. */
export function usePageNumber() {
  const route = useRoute(), router = useRouter()
  return computed<number>({
    get: () => /^[1-9]\d{0,3}$/.test(String(route.query.page)) ? Number(route.query.page) : 1,
    set: value => void router.push({ query: { ...route.query, page: value > 1 ? value : undefined } }),
  })
}
