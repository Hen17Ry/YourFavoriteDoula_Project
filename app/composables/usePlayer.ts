import type { Format, MediaSource, ModuleSlug, Quality } from '#shared/utils/program'
import { listHeights, pickSource } from '#shared/utils/program'

interface Options {
  slug: ModuleSlug
  kind: Exclude<Format, 'text'>
  /** Écrit sur l'écran verrouillé, que tout le monde peut voir : rien sur un bébé ni une naissance. */
  neutralTitle: string
  start: number
  seconds: number | null
  save: (position: number, keepalive?: boolean) => void
}
interface Connection { saveData?: boolean, effectiveType?: string }
const SAVE_EVERY = 15_000, SKIP = 10
/** Une adresse est renouvelée un peu avant sa fin. */
const MARGIN = 30_000

/** Lecture d'une vidéo ou d'un audio. Jamais automatique. Une adresse expirée ou une coupure reprend au même endroit. */
export function usePlayer(media: Readonly<Ref<HTMLMediaElement | null>>, options: Options) {
  const { slug, kind } = options
  const sources = shallowRef<MediaSource[]>([])
  const quality = ref<Quality>('auto')
  const position = ref(options.start), duration = ref(options.seconds ?? 0)
  const isPlaying = ref(false), isBusy = ref(false), isReady = ref(false)
  /** offline : connexion coupée. closed : l'accès a changé. again : le navigateur attend un second appui. failed : autre panne. */
  const problem = ref<'offline' | 'closed' | 'failed' | 'again' | null>(null)
  let until = 0, ceiling = Infinity, isLight = true, current: MediaSource | null = null
  let wanted = false, lastSave = 0, tries = 0, stalls = 0, timer: ReturnType<typeof setTimeout> | undefined

  const heights = computed(() => listHeights(sources.value))
  const canPlay = (type: string) => Boolean(media.value?.canPlayType(type))

  async function load(): Promise<boolean> {
    if (sources.value.length && Date.now() < until - MARGIN) return true
    try {
      const access = await $fetch('/api/program/media', { query: { slug, kind }, retry: 0, timeout: 10_000 })
      sources.value = access.sources
      until = Date.parse(access.expiresAt)
      return true
    }
    catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      problem.value = status === 403 || status === 401 ? 'closed' : status ? 'failed' : 'offline'
      return false
    }
  }

  /** Pose la bonne adresse, sans perdre l'endroit. */
  function mount(): boolean {
    const element = media.value
    const source = pickSource(sources.value, { quality: quality.value, isLight, ceiling, canPlay })
    if (!element || !source) {
      problem.value ??= 'failed'
      return false
    }
    if (current?.src === source.src && !element.error) return true
    current = source
    const at = position.value, rate = element.playbackRate
    element.src = source.src
    element.addEventListener('loadedmetadata', () => {
      element.currentTime = at
      element.playbackRate = rate
    }, { once: true })
    return true
  }

  async function play() {
    wanted = true
    problem.value = null
    // Safari n'accepte une lecture que peu après l'appui. L'adresse peut arriver bien plus tard : l'appui compte dès maintenant
    if (!current) media.value?.load()
    // Fini la dernière fois : on repart du début
    if (duration.value && position.value >= duration.value - 2) seek(0)
    isBusy.value = true
    if (!await load() || !mount()) {
      isBusy.value = false
      return
    }
    await media.value!.play().catch((error: Error) => {
      // Une autre demande a remplacé celle-ci : rien à dire. Le téléphone attend un second appui : la page le demande
      if (error.name !== 'NotAllowedError') return
      wanted = false
      problem.value = 'again'
    })
    isBusy.value = false
  }
  function pause() {
    wanted = false
    media.value?.pause()
  }
  function seek(to: number) {
    position.value = Math.min(Math.max(0, to), duration.value || Infinity)
    if (media.value?.readyState) media.value.currentTime = position.value
    if (!isPlaying.value) keep()
  }
  function setRate(rate: number) {
    if (media.value) media.value.defaultPlaybackRate = media.value.playbackRate = rate
    updateSession()
  }
  async function setQuality(value: Quality) {
    quality.value = value
    ceiling = Infinity
    if (!current) return
    const resume = isPlaying.value
    if (await load() && mount() && resume) await play()
  }

  function keep(keepalive = false) {
    lastSave = Date.now()
    options.save(position.value, keepalive)
  }

  /** Adresse expirée, réseau coupé ou accès fermé : on redemande une adresse, puis la lecture reprend où elle était. */
  function recover() {
    if (!current) return
    keep()
    until = 0
    current = null
    if (!navigator.onLine) {
      problem.value = 'offline'
      return
    }
    if (tries++ >= 4) {
      problem.value = 'failed'
      return
    }
    clearTimeout(timer)
    timer = setTimeout(async () => {
      if (wanted) await play()
      else if (await load()) mount()
    }, 500 * 2 ** tries)
  }
  function onOnline() {
    if (problem.value !== 'offline') return
    problem.value = null
    tries = 0
    if (wanted) play()
  }

  function updateSession() {
    const element = media.value
    if (!('mediaSession' in navigator) || !element || !isPlaying.value) return
    navigator.mediaSession.metadata = new MediaMetadata({ title: options.neutralTitle, artist: '', album: '', artwork: [{ src: '/logo/lecture.png', sizes: '256x256', type: 'image/png' }] })
    const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => play()], ['pause', pause],
      ['seekbackward', ({ seekOffset }) => seek(position.value - (seekOffset ?? SKIP))], ['seekforward', ({ seekOffset }) => seek(position.value + (seekOffset ?? SKIP))],
      ['seekto', ({ seekTime }) => seekTime !== undefined && seek(seekTime)],
    ]
    for (const [name, handler] of actions) {
      // Un navigateur peut ne pas connaître une commande
      try {
        navigator.mediaSession.setActionHandler(name, handler)
      }
      catch { /* Commande absente */ }
    }
    if (duration.value) navigator.mediaSession.setPositionState?.({ duration: duration.value, position: Math.min(position.value, duration.value), playbackRate: element.playbackRate })
  }

  const events = {
    onPlaying() {
      isPlaying.value = true
      isBusy.value = false
      problem.value = null
      tries = 0
      updateSession()
      if (Date.now() - lastSave > SAVE_EVERY) keep()
    },
    onPause() {
      isPlaying.value = false
      if (current) keep()
    },
    onTimeupdate() {
      const element = media.value
      // Pendant un changement d'adresse, l'élément revient à zéro : on garde l'ancien endroit
      if (!element || element.readyState < 2 || element.seeking) return
      position.value = element.currentTime
      if (isPlaying.value && Date.now() - lastSave > SAVE_EVERY) keep()
    },
    onDurationchange() {
      const value = media.value?.duration
      if (value && Number.isFinite(value)) duration.value = value
    },
    onWaiting() {
      isBusy.value = wanted
      // Deux attentes pendant la lecture : la qualité baisse toute seule
      if (quality.value !== 'auto' || !isPlaying.value || (current?.height ?? 0) <= 360 || media.value?.seeking || ++stalls < 2) return
      ceiling = 360
      stalls = 0
      if (mount()) play()
    },
    onEnded() {
      wanted = false
      position.value = duration.value
      keep()
    },
    onError: recover,
  }

  const onHide = () => {
    if (document.visibilityState === 'hidden' && isPlaying.value) keep(true)
  }
  const onLeave = () => isPlaying.value && keep(true)
  onMounted(async () => {
    const { connection } = navigator as Navigator & { connection?: Connection }
    isLight = matchMedia('(max-width: 63.99rem)').matches || Boolean(connection?.saveData) || /2g|3g/.test(connection?.effectiveType ?? '')
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('online', onOnline)
    // Adresses prêtes d'avance : un téléphone refuse une lecture lancée trop longtemps après l'appui
    await load()
    problem.value = problem.value === 'closed' ? 'closed' : null
    isReady.value = true
  })
  onBeforeUnmount(() => {
    onLeave()
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', onLeave)
    window.removeEventListener('online', onOnline)
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null
    media.value?.pause()
  })
  return { position, duration, isPlaying, isBusy, isReady, problem, quality, heights, play, pause, seek, setRate, setQuality, events }
}
