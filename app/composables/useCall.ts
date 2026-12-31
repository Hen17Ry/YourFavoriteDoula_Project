import type { LocalAudioTrack, LocalVideoTrack, Participant, RemoteTrackPublication, Room, Track } from 'livekit-client'
import type { FetchError } from 'ofetch'
import { CHAT_MAX, WAIT_EVERY } from '#shared/utils/rooms'

/**
 * L'appel, côté navigateur. Seul fichier qui connaît LiveKit : les composants ne voient que ce qui est renvoyé ici.
 * La caméra et le micro ne sont demandés qu'après un geste. Rien de ce qui est dit ou écrit n'est gardé.
 */
export type CallPhase = 'lobby' | 'waiting' | 'joining' | 'live' | 'left' | 'removed' | 'ended' | 'elsewhere' | 'failed' | 'down'
export type Access = 'idle' | 'asking' | 'ready' | 'refused' | 'missing' | 'busy'
export interface Guest {
  identity: string
  name: string
  isDoula: boolean
  isMe: boolean
  isMicOn: boolean
  isSpeaking: boolean
  hasHand: boolean
  /** Piste à montrer. Null : caméra coupée, ou audio seul. */
  camera: Track | null
  screen: Track | null
  /** Son des autres. Le mien n'est jamais rejoué. */
  sound: Track | null
}
export interface ChatLine { key: number, name: string, text: string, isMe: boolean }
type Entry = { status: 'waiting' } | { status: 'ready', token: string, url: string, isLocal: boolean }
type CallError = FetchError<{ data?: { code?: string } }>

/** Après une coupure, on essaie de revenir pendant ce temps. Ensuite, un bouton. */
const COME_BACK = 5 * 60_000
/** Une connexion faible un instant n'est pas un problème : on attend avant d'en parler. */
const WEAK_AFTER = 6000
const LOST_AFTER = 4000
/** Après un retour : quand commencer à compter ce qui arrive, et pendant combien de temps. */
const PROOF_AFTER = 3000, PROOF_TIME = 3000
const CHAT_KEPT = 200

export function useCall({ side, id, isGroup, onQuestions }: { side: 'mother' | 'doula', id: string, isGroup: boolean, onQuestions: () => void }) {
  const phase = ref<CallPhase>('lobby')
  const access = ref<Access>('idle')
  const isReconnecting = ref(false), isWeak = ref(false), isAudioOnly = ref(false), needsSound = ref(false)
  const people = shallowRef<Guest[]>([])
  const chat = ref<ChatLine[]>([]), unread = ref(0)
  const mics = shallowRef<{ id: string, name: string }[]>([]), mic = ref('')
  const preview = shallowRef<LocalVideoTrack | null>(null), level = ref(0)
  const isMicOn = ref(false), isCameraOn = ref(false), isSharing = ref(false), hasHand = ref(false)
  /** Dit par le service vidéo lui-même : vrai tant que le son est vraiment enregistré. */
  const isRecorded = ref(false)
  /** Un geste a échoué : « micro », « caméra » ou « écran ». */
  const trouble = ref<'mic' | 'camera' | 'screen' | null>(null)
  const canShare = ref(false)

  let kit: typeof import('livekit-client') | undefined
  let room: Room | undefined
  let voice: LocalAudioTrack | null = null
  let wantsCamera = false, wantsMic = false, isClosing = false
  let timer: ReturnType<typeof setTimeout> | undefined, weakTimer: ReturnType<typeof setTimeout> | undefined, lostTimer: ReturnType<typeof setTimeout> | undefined, proofTimer: ReturnType<typeof setTimeout> | undefined
  let meter: { context: AudioContext, frame: number } | undefined
  let awake: { release: () => Promise<void> } | null = null
  const hands = new Set<string>()

  const load = async () => kit ??= await import('livekit-client')
  const enter = () => $fetch<Entry>(`/api/${side}/room/enter`, { method: 'POST', body: { id }, retry: 0, timeout: 15_000 })
  /** Une panne arrive sans détail, seulement avec son numéro : le serveur n'en dit jamais plus. */
  const CODES: Partial<Record<number, string>> = { 401: 'login', 404: 'room-closed', 503: 'rooms-down' }
  const getCode = (error: unknown) => (error as CallError).data?.data?.code ?? CODES[(error as CallError).statusCode ?? 0] ?? 'network'

  // --- Avant d'entrer

  function stopMeter() {
    if (!meter) return
    cancelAnimationFrame(meter.frame)
    void meter.context.close().catch(() => {})
    meter = undefined
    level.value = 0
  }
  /** Une barre qui bouge quand on parle : la preuve que le micro marche. */
  function startMeter(track: MediaStreamTrack) {
    stopMeter()
    const context = new AudioContext(), analyser = context.createAnalyser()
    context.createMediaStreamSource(new MediaStream([track])).connect(analyser)
    analyser.fftSize = 512
    const samples = new Uint8Array(analyser.fftSize)
    const current = meter = { context, frame: 0 }
    const draw = () => {
      analyser.getByteTimeDomainData(samples)
      const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample - 128)), 0)
      level.value = Math.min(1, peak / 50)
      current.frame = requestAnimationFrame(draw)
    }
    draw()
  }
  const toAccess = (error: unknown): Access => {
    const { name } = error as Error
    return name === 'NotAllowedError' || name === 'SecurityError' ? 'refused' : name === 'NotReadableError' || name === 'AbortError' ? 'busy' : 'missing'
  }
  async function listMics() {
    const { Room } = await load()
    mics.value = (await Room.getLocalDevices('audioinput', false)).filter(({ deviceId }) => deviceId).map(({ deviceId, label }) => ({ id: deviceId, name: label }))
    const current = await voice?.getDeviceId() ?? mic.value
    // Certains navigateurs nomment autrement le micro par défaut : la liste montre alors le premier
    mic.value = mics.value.some(({ id }) => id === current) ? current : mics.value[0]?.id ?? ''
  }
  /** Demande l'autorisation, seulement ici. Sans caméra ou sans micro, on garde ce qui marche. */
  async function askAccess(withCamera: boolean): Promise<void> {
    if (access.value === 'asking') return
    access.value = 'asking'
    const { createLocalAudioTrack, createLocalVideoTrack, VideoPresets } = await load()
    let refusal: Access | null = null
    try {
      if (!voice) voice = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...mic.value ? { deviceId: mic.value } : {} })
      startMeter(voice.mediaStreamTrack)
    }
    catch (error) {
      refusal = toAccess(error)
    }
    try {
      if (withCamera && !preview.value) preview.value = await createLocalVideoTrack({ facingMode: 'user', resolution: VideoPresets.h540.resolution })
    }
    catch (error) {
      refusal ??= toAccess(error)
    }
    await listMics().catch(() => {})
    access.value = refusal ?? 'ready'
  }
  async function pickMic(device: string) {
    mic.value = device
    if (room) await room.switchActiveDevice('audioinput', device).catch(() => {})
    else if (voice) {
      await voice.setDeviceId(device).catch(() => {})
      startMeter(voice.mediaStreamTrack)
    }
  }
  function stopPreview() {
    preview.value?.stop()
    preview.value = null
  }
  /** Deux notes douces, dans les écouteurs ou le haut-parleur qui servira pendant l'appel. */
  function playTest() {
    const context = new AudioContext()
    for (const [index, pitch] of [523, 659].entries()) {
      const note = context.createOscillator(), volume = context.createGain(), at = context.currentTime + index * 0.35
      note.frequency.value = pitch
      volume.gain.setValueAtTime(0, at)
      volume.gain.linearRampToValueAtTime(0.25, at + 0.05)
      volume.gain.linearRampToValueAtTime(0, at + 0.6)
      note.connect(volume).connect(context.destination)
      note.start(at)
      note.stop(at + 0.65)
    }
    setTimeout(() => void context.close().catch(() => {}), 1500)
  }

  // --- Entrer, attendre, revenir

  async function join(withCamera: boolean) {
    clearTimeout(timer)
    isClosing = false
    wantsCamera = withCamera
    trouble.value = null
    if (!withCamera) stopPreview()
    // Un seul geste : l'autorisation est demandée ici si l'essai n'a pas été fait. En groupe sans caméra, rien n'est demandé : le micro est coupé.
    if (withCamera ? !preview.value : !isGroup && !voice) await askAccess(withCamera)
    wantsMic = !isGroup && voice !== null
    wantsCamera &&= preview.value !== null
    phase.value = 'joining'
    await tryEnter()
  }
  async function tryEnter() {
    if (isClosing) return
    try {
      const entry = await enter()
      if (isClosing) return
      if (entry.status === 'ready') return await connect(entry)
      phase.value = 'waiting'
    }
    catch (error) {
      const code = getCode(error)
      if (code === 'room-excluded') return finish('removed')
      if (code === 'room-closed') return finish('ended')
      if (code === 'login') return finish('failed')
      // Le service vidéo est en panne : on le dit, et on continue d'essayer
      phase.value = code === 'rooms-down' ? 'down' : phase.value === 'waiting' ? 'waiting' : 'failed'
      if (phase.value === 'failed') return
    }
    timer = setTimeout(tryEnter, WAIT_EVERY)
  }

  async function connect({ token, url, isLocal }: Extract<Entry, { status: 'ready' }>) {
    const { Room } = await load()
    stopMeter()
    const next = new Room({ adaptiveStream: true, dynacast: true, publishDefaults: { simulcast: true, dtx: true, red: true, stopMicTrackOnMute: false }, disconnectOnPageLeave: true })
    listen(next)
    try {
      // Sur cette machine, aucun serveur extérieur ne sert à trouver le chemin
      await next.connect(url, token, isLocal ? { rtcConfig: { iceServers: [] } } : {})
    }
    catch {
      next.removeAllListeners()
      void next.disconnect()
      if (isReconnecting.value) throw Object.assign(new Error('retour'), { statusCode: 503 })
      phase.value = 'failed'
      return
    }
    if (isClosing) return void next.disconnect()
    room = next
    phase.value = 'live'
    isReconnecting.value = false
    isRecorded.value = next.isRecording
    canShare.value = side === 'doula' && 'getDisplayMedia' in (navigator.mediaDevices ?? {})
    needsSound.value = !next.canPlaybackAudio
    void keepAwake()
    await publishFirst(next)
    if (isAudioOnly.value) applyAudioOnly()
    read()
  }
  /** En groupe, chacune entre le micro coupé : rien n'est envoyé avant son geste. */
  async function publishFirst({ localParticipant: me }: Room) {
    const camera = preview.value, sound = voice
    // Publiées : elles appartiennent maintenant à l'appel
    voice = null
    preview.value = null
    if (!wantsMic) sound?.stop()
    else await act('mic', () => sound ? me.publishTrack(sound) : me.setMicrophoneEnabled(true, mic.value ? { deviceId: mic.value } : undefined))
    if (!wantsCamera) camera?.stop()
    else await act('camera', () => camera ? me.publishTrack(camera) : me.setCameraEnabled(true, { facingMode: 'user', resolution: kit!.VideoPresets.h540.resolution }), false)
  }

  function listen(current: Room) {
    const { RoomEvent, ConnectionQuality, DisconnectReason, Track: { Source } } = kit!
    for (const event of [
      RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.ParticipantAttributesChanged,
    ] as const) current.on(event, read)
    current.on(RoomEvent.ParticipantConnected, () => {
      // Celle qui arrive ne sait pas que ma main est levée
      if (hasHand.value) void sendHand()
    })
    current.on(RoomEvent.ParticipantDisconnected, ({ identity }) => hands.delete(identity))
    current.on(RoomEvent.TrackPublished, publication => void (isAudioOnly.value && publication.source === Source.Camera && publication.setSubscribed(false)))
    current.on(RoomEvent.SignalReconnecting, () => {
      // Un instant sans réponse ne se voit pas. Au-delà, on le dit, même si l'image semble seulement figée
      clearTimeout(lostTimer)
      lostTimer = setTimeout(() => isReconnecting.value = room === current, LOST_AFTER)
    })
    current.on(RoomEvent.Reconnecting, () => isReconnecting.value = true)
    current.on(RoomEvent.Reconnected, () => {
      clearTimeout(lostTimer)
      isReconnecting.value = false
      read()
      clearTimeout(proofTimer)
      proofTimer = setTimeout(() => void proveReturn(current), PROOF_AFTER)
    })
    current.on(RoomEvent.RecordingStatusChanged, (isOn) => {
      isRecorded.value = isOn
      onQuestions()
    })
    current.on(RoomEvent.AudioPlaybackStatusChanged, () => needsSound.value = !current.canPlaybackAudio)
    current.on(RoomEvent.ConnectionQualityChanged, (quality, person) => {
      if (!person.isLocal) return
      const isPoor = quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost
      if (isPoor) return void (weakTimer ??= setTimeout(() => isWeak.value = true, WEAK_AFTER))
      clearTimeout(weakTimer)
      weakTimer = undefined
      isWeak.value = false
    })
    current.on(RoomEvent.DataReceived, (bytes, person, _kind, topic) => person && receive(bytes, person, topic))
    current.on(RoomEvent.Disconnected, (reason) => {
      if (room !== current) return
      drop()
      if (isClosing) return
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) return finish('elsewhere')
      // Sortie, terminée, ou simple coupure : le serveur le sait. Si la place est toujours là, on y retourne
      void comeBack()
    })
  }
  function drop() {
    clearTimeout(lostTimer)
    clearTimeout(proofTimer)
    room = undefined
    people.value = []
    hands.clear()
  }
  /** Octets reçus des autres, pour le son puis l'image. Null : personne n'envoie, ou l'image n'est pas regardée ; il n'y a rien à prouver. */
  const countReceived = (current: Room) => Promise.all((['audio', 'video'] as const).map(async (kind) => {
    if (kind === 'video' && (isAudioOnly.value || document.hidden)) return null
    const tracks = [...current.remoteParticipants.values()].flatMap(person => [...person.trackPublications.values()]).flatMap(({ track, isMuted }) => track && !isMuted && String(track.kind) === kind ? [track] : [])
    if (!tracks.length) return null
    let total = 0
    for (const track of tracks) (await track.getRTCStatsReport())?.forEach((row: { type: string, bytesReceived?: number }) => total += row.type === 'inbound-rtp' ? row.bytesReceived ?? 0 : 0)
    return total
  }))
  /**
   * Après une coupure, Firefox se dit parfois reconnecté alors que plus rien n'arrive : une image figée, sans fin et sans message. On compte ce
   * qui arrive. Rien ? On sort et on revient à la même place, avec un nouveau jeton.
   */
  async function proveReturn(current: Room) {
    const before = await countReceived(current)
    await new Promise(resolve => proofTimer = setTimeout(resolve, PROOF_TIME))
    const after = await countReceived(current)
    const isDead = after.some((total, kind) => total !== null && before[kind] !== null && total <= before[kind]!)
    if (room !== current || isClosing || isReconnecting.value || !isDead) return
    drop()
    current.removeAllListeners()
    await current.disconnect()
    void comeBack()
  }
  async function comeBack() {
    const until = Date.now() + COME_BACK
    wantsCamera = isCameraOn.value
    wantsMic = isMicOn.value
    isReconnecting.value = true
    while (!isClosing && Date.now() < until) {
      try {
        const entry = await enter()
        if (isClosing) return
        if (entry.status === 'ready') return await connect(entry)
        // Sa doula n'est plus là : l'écran d'attente, sans perdre la place
        if (side === 'mother') {
          isReconnecting.value = false
          phase.value = 'waiting'
          timer = setTimeout(tryEnter, WAIT_EVERY)
          return
        }
      }
      catch (error) {
        const code = getCode(error)
        if (code === 'room-excluded') return finish('removed')
        if (code === 'room-closed') return finish('ended')
      }
      await new Promise(resolve => timer = setTimeout(resolve, 3000))
    }
    if (!isClosing) finish('failed')
  }

  function finish(next: CallPhase) {
    isClosing = true
    clearTimeout(timer)
    clearTimeout(weakTimer)
    clearTimeout(lostTimer)
    clearTimeout(proofTimer)
    stopMeter()
    stopPreview()
    voice?.stop()
    voice = null
    const current = room
    room = undefined
    void current?.disconnect()
    void awake?.release().catch(() => {})
    awake = null
    people.value = []
    // La discussion écrite disparaît avec l'appel
    chat.value = []
    unread.value = 0
    hands.clear()
    isReconnecting.value = isWeak.value = isMicOn.value = isCameraOn.value = isSharing.value = hasHand.value = isRecorded.value = false
    access.value = 'idle'
    phase.value = next
  }
  const leave = () => finish('left')
  const reset = () => finish('lobby')

  // --- Pendant

  const isDoulaPerson = (person: Participant) => person.attributes.role === 'doula'
  function read() {
    if (!room || !kit) return
    const { Source } = kit.Track
    const toGuest = (person: Participant, isMe: boolean): Guest => {
      const pick = (source: Track.Source) => {
        const publication = person.getTrackPublication(source)
        return publication?.track && !publication.isMuted ? publication.track : null
      }
      return { identity: person.identity, name: person.name ?? '', isDoula: isDoulaPerson(person), isMe, isMicOn: person.isMicrophoneEnabled, isSpeaking: person.isSpeaking, hasHand: isMe ? hasHand.value : hands.has(person.identity), camera: !isMe && isAudioOnly.value ? null : pick(Source.Camera), screen: pick(Source.ScreenShare), sound: isMe ? null : person.getTrackPublication(Source.Microphone)?.track ?? null }
    }
    const others = [...room.remoteParticipants.values()].map(person => toGuest(person, false))
    people.value = [toGuest(room.localParticipant, true), ...others.sort((a, b) => Number(b.isDoula) - Number(a.isDoula) || a.name.localeCompare(b.name, 'fr') || a.identity.localeCompare(b.identity))]
    isMicOn.value = room.localParticipant.isMicrophoneEnabled
    isCameraOn.value = room.localParticipant.isCameraEnabled
    isSharing.value = room.localParticipant.isScreenShareEnabled
  }
  /** Chaque geste dit s'il a échoué : le bouton ne ment jamais. */
  async function act(what: 'mic' | 'camera' | 'screen', work: () => Promise<unknown> | undefined, isFresh = true) {
    if (isFresh) trouble.value = null
    try {
      await work()
    }
    catch (error) {
      // Fermer la fenêtre de partage n'est pas une panne
      if (!(what === 'screen' && (error as Error).name === 'NotAllowedError')) trouble.value = what
    }
    read()
  }
  const setMic = async (isOn: boolean) => {
    await act('mic', () => room?.localParticipant.setMicrophoneEnabled(isOn, mic.value ? { deviceId: mic.value } : undefined))
    // Elle parle : sa main n'a plus à rester levée
    if (isOn && hasHand.value) await setHand(false)
  }
  const setCamera = async (isOn: boolean) => {
    if (isOn && isAudioOnly.value) setAudioOnly(false)
    await act('camera', () => room?.localParticipant.setCameraEnabled(isOn, { facingMode: 'user', resolution: kit!.VideoPresets.h540.resolution }))
  }
  const setScreen = (isOn: boolean) => act('screen', () => room?.localParticipant.setScreenShareEnabled(isOn, { audio: false, contentHint: 'detail' }))

  /** Audio seul : ma caméra s'éteint, et l'image des autres ne se télécharge plus. Un écran partagé reste visible. */
  let hadCamera = false
  function applyAudioOnly() {
    const { Source } = kit!.Track
    for (const person of room?.remoteParticipants.values() ?? []) (person.getTrackPublication(Source.Camera) as RemoteTrackPublication | undefined)?.setSubscribed(!isAudioOnly.value)
  }
  function setAudioOnly(isOn: boolean) {
    if (isAudioOnly.value === isOn) return
    isAudioOnly.value = isOn
    if (isOn) {
      hadCamera = isCameraOn.value
      isWeak.value = false
    }
    applyAudioOnly()
    if (isOn && hadCamera) void setCamera(false)
    else if (!isOn && hadCamera) void setCamera(true)
    read()
  }

  // --- Écrire, lever la main. D'un navigateur à l'autre, jamais gardé.

  const say = (topic: string, content: object) => room?.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(content)), { reliable: true, topic })
  let key = 0
  const addLine = (line: Omit<ChatLine, 'key'>) => chat.value = [...chat.value, { ...line, key: key++ }].slice(-CHAT_KEPT)
  async function write(text: string): Promise<boolean> {
    const clean = text.trim().slice(0, CHAT_MAX)
    if (!clean || !room) return false
    try {
      await say('chat', { text: clean })
    }
    catch {
      return false
    }
    addLine({ name: '', text: clean, isMe: true })
    return true
  }
  const sendHand = async () => {
    await say('hand', { isUp: hasHand.value })?.catch(() => {})
  }
  async function setHand(isUp: boolean) {
    hasHand.value = isUp
    await sendHand()
    read()
  }
  /** L'autre page relit ce que le serveur lui permet de voir : le message ne contient rien d'autre. */
  const tellOthers = () => void say('questions', {})?.catch(() => {})
  /** Le contenu vient d'un autre navigateur : rien n'est cru sans être vérifié. Le prénom vient du jeton, jamais du message. */
  function receive(bytes: Uint8Array, person: Participant, topic?: string) {
    let content: { text?: unknown, isUp?: unknown }
    try {
      content = JSON.parse(new TextDecoder().decode(bytes)) as typeof content
    }
    catch {
      return
    }
    if (topic === 'questions') return onQuestions()
    if (topic === 'hand') {
      if (content.isUp === true) hands.add(person.identity)
      else hands.delete(person.identity)
      return read()
    }
    if (topic !== 'chat' || typeof content.text !== 'string') return
    const text = content.text.trim().slice(0, CHAT_MAX)
    if (!text) return
    addLine({ name: person.name ?? '', text, isMe: false })
    unread.value++
  }

  const markRead = () => void (unread.value = 0)
  const playSound = () => void room?.startAudio().catch(() => {})
  /** L'écran du téléphone ne s'éteint pas pendant l'appel. */
  async function keepAwake() {
    if (phase.value !== 'live' || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
    awake = await navigator.wakeLock.request('screen').catch(() => null)
  }
  onMounted(() => document.addEventListener('visibilitychange', keepAwake))
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', keepAwake)
    finish('left')
  })

  return {
    phase, access, isReconnecting, isWeak, isAudioOnly, needsSound, people, chat, unread, mics, mic, preview, level, isMicOn, isCameraOn, isSharing, hasHand, trouble, canShare,
    askAccess, pickMic, playTest, stopPreview, join, leave, reset, setMic, setCamera, setScreen, setAudioOnly, setHand, write, tellOthers, isRecorded, markRead, playSound,
  }
}
export type Call = ReturnType<typeof useCall>
