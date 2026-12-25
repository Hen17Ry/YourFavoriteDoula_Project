/** Données d'une page privée. Une relecture qui échoue garde les dernières valeurs connues à l'écran. */
export function useKept<T>(data: Readonly<Ref<T>>, error: Readonly<Ref<{ statusCode?: number } | null | undefined>>) {
  if (error.value || !data.value) throw createError({ status: error.value?.statusCode ?? 503, fatal: true })
  const kept = shallowRef(data.value as NonNullable<T>)
  watch(data, (value) => {
    if (value) kept.value = value
  })
  return kept
}
