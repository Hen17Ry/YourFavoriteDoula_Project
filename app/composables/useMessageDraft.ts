interface Draft { text: string, sendId: string, tried: string | null, at: number }
const PREFIX = 'message:'
const KEPT = 7 * 24 * 60 * 60_000

function read(key: string): Draft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null
    return draft && typeof draft.text === 'string' && Date.now() - draft.at < KEPT ? draft : null
  }
  catch {
    return null
  }
}

/** À la déconnexion et à la suppression du compte : aucun brouillon ne reste sur l'appareil. */
export function forgetDrafts() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key)
  }
  catch { /* Stockage refusé : il n'y a rien à effacer */ }
}

/**
 * Le texte en cours, gardé sur cet appareil sept jours au plus : une coupure, une session finie ou une page fermée ne le perd pas.
 * Chaque envoi porte un numéro. Répété par le réseau, il garde le même, et le serveur ne garde qu'un message. Un texte changé
 * après un essai en reçoit un nouveau : il ne peut pas être pris pour l'ancien.
 */
export function useMessageDraft(key: string) {
  const text = ref('')
  const isKept = ref(false)
  let sendId = '', tried: string | null = null
  function store() {
    try {
      if (text.value) localStorage.setItem(PREFIX + key, JSON.stringify({ text: text.value, sendId, tried, at: Date.now() } satisfies Draft))
      else localStorage.removeItem(PREFIX + key)
      isKept.value = Boolean(text.value)
    }
    catch {
      isKept.value = false
    }
  }
  /** `arrived` : les envois déjà reçus par le serveur. Un brouillon parti avant la coupure s'efface. */
  function restore(arrived: (string | null)[]) {
    const draft = read(PREFIX + key)
    if (!draft) return store()
    if (draft.tried === draft.text && arrived.includes(draft.sendId)) return clear()
    text.value = draft.text
    sendId = draft.sendId
    tried = draft.tried
    isKept.value = true
  }
  function clear() {
    text.value = ''
    sendId = ''
    tried = null
    store()
  }
  /** Le numéro de cet envoi, écrit sur l'appareil avant de partir. */
  function start(): string {
    if (!sendId || tried !== text.value) sendId = crypto.randomUUID()
    tried = text.value
    store()
    return sendId
  }
  const renew = () => {
    tried = null
    store()
  }
  watch(text, store)
  return { text, isKept, restore, clear, start, renew }
}
