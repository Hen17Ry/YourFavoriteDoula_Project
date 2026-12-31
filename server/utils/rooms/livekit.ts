import { AccessToken, RoomServiceClient, TrackSource, TrackType, TwirpError, WebhookReceiver } from 'livekit-server-sdk'
import { RoomsDown } from './provider'
import type { RoomEvent, RoomProvider } from './provider'

export interface LivekitOptions {
  /** Adresse vue par ce serveur, jamais par un navigateur. */
  url: string
  publicUrl: string
  apiKey: string
  apiSecret: string
  isLocal: boolean
}
/** Ne sert qu'à entrer. Une fois dedans, le service renouvelle lui-même la connexion. */
export const TOKEN_SECONDS = 120
const TYPES: Partial<Record<string, RoomEvent['type']>> = { participant_joined: 'joined', participant_left: 'left', participant_connection_aborted: 'failed', room_finished: 'closed' }

/** Seul fichier du serveur qui connaît LiveKit. */
export function createLivekit({ url, publicUrl, apiKey, apiSecret, isLocal }: LivekitOptions): RoomProvider {
  const service = new RoomServiceClient(url.replace(/^ws/, 'http'), apiKey, apiSecret, { requestTimeout: 5 })
  const receiver = new WebhookReceiver(apiKey, apiSecret)
  /** « Déjà fait » n'est pas une panne. Tout le reste l'est. */
  async function ask<T>(work: Promise<T>): Promise<T | null> {
    try {
      return await work
    }
    catch (error) {
      if (error instanceof TwirpError && error.status === 404) return null
      // Sans la cause : elle peut contenir une adresse
      throw new RoomsDown()
    }
  }

  return {
    publicUrl, isLocal,
    async open(room, maxPeople) {
      // Quelques minutes sans personne : une coupure de la doula ne ferme pas la salle
      await ask(service.createRoom({ name: room, maxParticipants: maxPeople, emptyTimeout: 10 * 60, departureTimeout: 5 * 60 }))
    },
    makeToken({ room, identity, firstName, isDoula }) {
      const token = new AccessToken(apiKey, apiSecret, { identity, name: firstName, ttl: TOKEN_SECONDS, attributes: { role: isDoula ? 'doula' : 'mother' } })
      token.addGrant({
        room, roomJoin: true, canSubscribe: true, canPublish: true, canPublishData: true, canUpdateOwnMetadata: false,
        canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA, ...isDoula ? [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] : []],
        // Jamais ces droits, même pour la doula : ses gestes passent par notre serveur, qui les vérifie
        roomAdmin: false, roomCreate: false, roomList: false, roomRecord: false, hidden: false, recorder: false,
      })
      return token.toJwt()
    },
    async listPeople(room) {
      // Une salle absente répond parfois par une liste vide : on demande d'abord si elle existe
      const rooms = await ask(service.listRooms([room]))
      if (!rooms?.length) return null
      const people = await ask(service.listParticipants(room))
      return people?.map(({ identity, tracks }) => {
        const mic = tracks.find(({ type, source }) => type === TrackType.AUDIO && source === TrackSource.MICROPHONE)
        return { identity, mic: mic ? { id: mic.sid, isMuted: mic.muted } : null }
      }) ?? null
    },
    async remove(room, identity) {
      await ask(service.removeParticipant(room, identity))
    },
    async mute(room, { identity, mic }) {
      if (mic && !mic.isMuted) await ask(service.mutePublishedTrack(room, identity, mic.id, true))
    },
    async close(room) {
      await ask(service.deleteRoom(room))
    },
    async verifyEvent(body, signature) {
      if (!signature) return null
      try {
        const { id, event, room, participant, createdAt } = await receiver.receive(body, signature)
        const name = room?.name
        if (!id || !name) return null
        return { id, type: TYPES[event] ?? 'other', room: name, identity: participant?.identity || null, at: new Date(Number(createdAt) * 1000) }
      }
      catch {
        return null
      }
    },
    async check() {
      await ask(service.listRooms(['aucune']))
    },
  }
}
