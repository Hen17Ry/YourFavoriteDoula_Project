/** Salle d'appel. Arrive dans les pages : pas de Zod ici. Fonctionnement : docs/appels-video.md. */
const MINUTE = 60_000
/** La salle ouvre dix minutes avant l'heure, et reste ouverte une demi-heure après la fin prévue : on ne coupe pas une phrase. */
export const ROOM_BEFORE = 10 * MINUTE
export const ROOM_AFTER = 30 * MINUTE

export type RoomKind = 'call' | 'appointment' | 'session'
interface Range { startsAt: Date | string, endsAt: Date | string }
const toTime = (value: Date | string) => new Date(value).getTime()
export const getRoomTimes = ({ startsAt, endsAt }: Range) => ({ opensAt: toTime(startsAt) - ROOM_BEFORE, closesAt: toTime(endsAt) + ROOM_AFTER })
export const isRoomTime = (range: Range, now: number) => {
  const { opensAt, closesAt } = getRoomTimes(range)
  return now >= opensAt && now < closesAt
}
/** Les seules pages où le navigateur peut demander la caméra et le micro. */
export const isRoomPath = (path: string) => /^\/(?:espace|doula)\/appel\/[^/?#]+\/?(?:[?#]|$)/.test(path)
export const isDoulaRoomPath = (path: string) => path.startsWith('/doula/') && isRoomPath(path)

/** « 1 h 30 », « 45 min ». */
export const formatLength = (minutes: number) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}`

/** Texte de l'accord affiché à la mère. Modifié : il change de version. */
export const RECORDING_VERSION = 'enregistrement-1'
/** Temps pour répondre à la demande. Ensuite, elle disparaît. */
export const ASK_SECONDS = 120

export const CALL_QUESTION_MAX = 300
export const CALL_QUESTIONS_MAX = 20
/** Un message de la discussion écrite. Il passe d'un navigateur à l'autre et n'est gardé nulle part. */
export const CHAT_MAX = 1000
/** Temps entre deux « ma doula est-elle là ? ». */
export const WAIT_EVERY = 5000
