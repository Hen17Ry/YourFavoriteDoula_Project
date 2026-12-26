export type Light = 'day' | 'night'

/** Lecture de jour ou de nuit. Sans choix, l'écran suit le réglage du téléphone. Le choix tient dans un cookie, lu par le serveur : pas d'éclair blanc. */
export function useLight() {
  const cookie = useCookie<Light | null>(import.meta.dev ? 'light' : '__Host-light', {
    path: '/', secure: !import.meta.dev, sameSite: 'lax', maxAge: 365 * 24 * 60 * 60, default: () => null,
    decode: value => value === 'day' || value === 'night' ? value : null,
  })
  const light = useState<Light | null>('light', () => cookie.value)
  function setLight(value: Light) {
    light.value = value
    cookie.value = value
  }
  return { light, setLight }
}
