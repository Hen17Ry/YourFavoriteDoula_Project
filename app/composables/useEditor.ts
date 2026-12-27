import type { InjectionKey, Ref } from 'vue'
import type { FetchError } from 'ofetch'
import contents from '~~/i18n/pages/contenus.fr.json'
import type { Body, FileKind } from '#shared/utils/content-fields'
import { PART_SIZE } from '#shared/utils/content-fields'

type Named = Record<string, { label: string, example?: string, where?: string, row?: string, add?: string }>
/** Étiquette, exemple et endroit d'un champ. */
export const getFieldWords = (name: string) => (contents.fields as Named)[name] ?? { label: name }
export const getOption = (field: string, value: string) => (contents.options as Record<string, Record<string, string>>)[field]?.[value] ?? value

export interface KnownFile { id: string, kind: FileKind, label: string, size: number, width: number | null, height: number | null }
/** Fournie par l'éditeur à ses champs : le contenu et les fichiers déjà envoyés. */
export const editorKey: InjectionKey<{ id: string, files: Ref<KnownFile[]> }> = Symbol('éditeur')

export type SaveState = 'idle' | 'typing' | 'saving' | 'saved' | 'offline' | 'invalid' | 'session' | 'conflict'
export interface Conflict { by: string | null, revision: number, draft: Body }
type SaveError = FetchError<{ data?: { code?: string, field?: string, revision?: number, by?: string | null, draft?: Body } }>
const PAUSE = 1200, RETRY = 5000

/**
 * Enregistre un brouillon tout seul, un envoi à la fois. Une coupure : le texte reste à l'écran et repart. Quelqu'un d'autre a
 * écrit : plus rien ne part avant que la personne choisisse.
 */
export function useAutosave(id: string, body: Body, start: number, onSaved: (saved: { state: string, problems: string[], drafts: string[] }) => void) {
  const state = ref<SaveState>('idle'), field = ref(''), at = ref<Date | null>(null)
  const conflict = shallowRef<Conflict | null>(null)
  let revision = start, isDirty = false, isSilent = false
  let running: Promise<void> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const plan = (delay: number) => {
    clearTimeout(timer)
    timer = setTimeout(save, delay)
  }
  function save(): Promise<void> {
    clearTimeout(timer)
    if (running) return running.then(() => isDirty && !conflict.value && state.value !== 'offline' ? save() : undefined)
    if (!isDirty || conflict.value) return Promise.resolve()
    isDirty = false
    state.value = 'saving'
    running = $fetch('/api/contents/save', { method: 'PUT', body: { id, revision, body: JSON.parse(JSON.stringify(body)) as Body }, retry: 0, timeout: 15_000 }).then((saved) => {
      revision = saved.revision
      at.value = new Date()
      state.value = isDirty ? 'typing' : 'saved'
      onSaved(saved)
    }).catch((error: SaveError) => {
      const { statusCode, data } = error
      isDirty = true
      if (statusCode === 409 && data?.data?.draft) {
        conflict.value = { by: data.data.by ?? null, revision: data.data.revision!, draft: data.data.draft }
        state.value = 'conflict'
      }
      else if (statusCode === 400) {
        field.value = data?.data?.field ?? ''
        state.value = 'invalid'
      }
      else if (statusCode === 401 || statusCode === 403) state.value = 'session'
      else state.value = 'offline'
      if (state.value === 'offline' || state.value === 'session') plan(RETRY)
    }).finally(() => {
      running = null
    })
    return running.then(() => isDirty && state.value === 'typing' ? plan(PAUSE) : undefined)
  }
  watch(body, () => {
    if (isSilent) return
    isDirty = true
    if (!conflict.value) {
      if (state.value !== 'offline' && state.value !== 'session') state.value = 'typing'
      plan(PAUSE)
    }
  }, { deep: true })
  /** Remplace tout le texte sans l'envoyer : il vient du serveur. */
  async function replace(next: Body, at: number) {
    isSilent = true
    for (const key of Object.keys(body)) if (!(key in next)) Reflect.deleteProperty(body, key)
    Object.assign(body, JSON.parse(JSON.stringify(next)))
    await nextTick()
    isSilent = false
    isDirty = false
    revision = at
    conflict.value = null
    state.value = 'idle'
  }
  async function settle(choice: 'mine' | 'theirs') {
    const { revision: theirs, draft } = conflict.value!
    if (choice === 'theirs') return replace(draft, theirs)
    revision = theirs
    conflict.value = null
    isDirty = true
    await save()
  }
  const hasLeft = () => isDirty || running !== null
  const warn = (event: BeforeUnloadEvent) => {
    if (hasLeft()) event.preventDefault()
  }
  const online = () => void save()
  onMounted(() => {
    window.addEventListener('beforeunload', warn)
    window.addEventListener('online', online)
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    window.removeEventListener('beforeunload', warn)
    window.removeEventListener('online', online)
  })
  return { state, field, at, conflict, save, settle, replace, hasLeft }
}

export type UploadState = 'idle' | 'sending' | 'waiting' | 'checking'
export type UploadProblem = 'size' | 'type' | 'image' | 'pdf' | 'full' | 'closed' | 'unreadable' | 'failed'
type UploadError = FetchError<{ data?: { code?: string } }>
interface Kept { id: string, name: string, size: number, changed: number, part: number }
/**
 * Envoie un fichier morceau par morceau. Coupure : l'envoi demande au serveur où il en est, puis continue. Page fermée : le même
 * fichier choisi à nouveau reprend là où il s'était arrêté.
 */
export function useUpload(contentId: string, kind: FileKind, name: string) {
  const state = ref<UploadState>('idle'), percent = ref(0), problem = ref<UploadProblem | null>(null), kept = shallowRef<Kept | null>(null)
  const key = `envoi:${contentId}:${name}`
  let isStopped = false
  const keep = (value: Kept | null) => {
    kept.value = value
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value))
      else localStorage.removeItem(key)
    }
    catch {
      // Stockage refusé par le navigateur : l'envoi marche, sans reprise après une fermeture
    }
  }
  onMounted(() => {
    try {
      kept.value = JSON.parse(localStorage.getItem(key) ?? 'null') as Kept | null
    }
    catch {
      kept.value = null
    }
  })
  onBeforeUnmount(() => {
    isStopped = true
  })
  const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
  const fail = (value: UploadProblem) => {
    problem.value = value
    state.value = 'idle'
    return null
  }
  /** Une panne de réseau ou du serveur se réessaie. Un refus, non. */
  async function insist<T>(request: () => Promise<T>): Promise<T> {
    for (let turn = 0; ; turn++) {
      try {
        return await request()
      }
      catch (error) {
        const status = (error as UploadError).statusCode ?? 0
        if (isStopped || (status > 0 && status < 500 && status !== 429)) throw error
        state.value = 'waiting'
        await wait(Math.min(1000 * 2 ** turn, 15_000))
      }
    }
  }
  async function send(file: File): Promise<KnownFile | null> {
    isStopped = false
    problem.value = null
    const same = kept.value?.name === file.name && kept.value.size === file.size && kept.value.changed === file.lastModified ? kept.value : null
    percent.value = 0
    state.value = 'sending'
    try {
      let id = same?.id ?? '', received = 0
      if (same) {
        const found = await insist(() => $fetch('/api/files/state', { query: { id }, retry: 0 })).catch(() => null)
        if (found?.state === 'UPLOADING') received = found.received
        else id = ''
      }
      if (!id) {
        const started = await insist(() => $fetch('/api/files/start', { method: 'POST', body: { contentId, kind, size: file.size, label: file.name.slice(0, 200) }, retry: 0 }))
        // Étape 13 : un envoi « tus », direct vers le service de vidéos, s'ajoute ici. Le reste de l'éditeur ne change pas.
        if (started.target.protocol !== 'parts') return fail('closed')
        id = started.id
      }
      while (received < file.size) {
        if (isStopped) return null
        percent.value = Math.floor(received / file.size * 100)
        keep({ id, name: file.name, size: file.size, changed: file.lastModified, part: percent.value })
        const part = await file.slice(received, received + PART_SIZE).arrayBuffer()
        const result = await insist(() => $fetch('/api/files/part', { method: 'PUT', query: { id, offset: String(received) }, body: part, headers: { 'content-type': 'application/octet-stream' }, retry: 0, timeout: 60_000 }))
        received = result.received
        state.value = 'sending'
      }
      percent.value = 100
      state.value = 'checking'
      const ready = await insist(() => $fetch('/api/files/finish', { method: 'POST', body: { id }, retry: 0, timeout: 120_000 }))
      keep(null)
      state.value = 'idle'
      return ready
    }
    catch (error) {
      const code = (error as UploadError).data?.data?.code ?? ''
      keep(null)
      return isStopped ? null : fail((['size', 'type', 'image', 'pdf', 'full', 'closed'] as string[]).includes(code) ? code as UploadProblem : 'failed')
    }
  }
  function stop() {
    isStopped = true
    state.value = 'idle'
    keep(null)
  }
  return { state, percent, problem, kept, send, stop }
}

/** La durée, lue par le navigateur. Null : il ne sait pas lire ce fichier. */
export const readSeconds = (file: string, kind: 'video' | 'audio') => new Promise<number | null>((resolve) => {
  const media = document.createElement(kind)
  const timer = setTimeout(() => resolve(null), 20_000)
  const end = (value: number | null) => {
    clearTimeout(timer)
    media.removeAttribute('src')
    resolve(value)
  }
  media.preload = 'metadata'
  media.onloadedmetadata = () => end(Number.isFinite(media.duration) ? Math.max(1, Math.round(media.duration)) : null)
  media.onerror = () => end(null)
  media.src = getPreview(file)
})
