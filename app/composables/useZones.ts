import { getTimeZones } from '#shared/utils/places'

/** Noms lisibles des fuseaux : « Africa/Porto-Novo » devient « Porto-Novo (Afrique) ». */
export function useZones() {
  const { t, te } = useI18n()
  function readable(zone: string) {
    const [region = '', ...city] = zone.replaceAll('_', ' ').split('/')
    const key = `account.profile.regions.${region}`
    return city.length ? `${city.join(', ')} (${te(key) ? t(key) : region})` : zone
  }
  /** Plus de 400 lignes : à demander seulement quand la liste s'ouvre. */
  function list(current: string) {
    const zones = getTimeZones()
    return (zones.includes(current) ? zones : [...zones, current]).map(id => ({ id, name: readable(id) })).sort((a, b) => a.name.localeCompare(b.name))
  }
  return { readable, list }
}
