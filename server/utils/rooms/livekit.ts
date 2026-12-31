import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import { AccessToken, EgressClient, EgressStatus, EncodedFileOutput, EncodedFileType, EncodingOptions, RoomServiceClient, TrackSource, TrackType, TwirpError, WebhookReceiver } from 'livekit-server-sdk'
import { RoomsDown } from './provider'
import type { Recorder, RoomEvent, RoomProvider } from './provider'

export interface LivekitOptions {
  /** Adresse vue par ce serveur, jamais par un navigateur. */
  url: string
  publicUrl: string
  apiKey: string
  apiSecret: string
  isLocal: boolean
  /** Dossier commun avec le service d'enregistrement, et adresse où il dit s'il va bien. */
  recording: { folder: string, healthUrl: string } | null
}
/** Ne sert qu'à entrer. Une fois dedans, le service renouvelle lui-même la connexion. */
export const TOKEN_SECONDS = 120
const TYPES: Partial<Record<string, RoomEvent['type']>> = { participant_joined: 'joined', participant_left: 'left', participant_connection_aborted: 'failed', room_finished: 'closed' }

/** `ParticipantInfo.Kind.EGRESS` : la bibliothèque ne redonne pas ce nom. */
const EGRESS_KIND = 2

/** Seul fichier du serveur qui connaît LiveKit. */
export function createLivekit({ url, publicUrl, apiKey, apiSecret, isLocal, recording }: LivekitOptions): RoomProvider {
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

  const recorder = recording && createRecorder(new EgressClient(url.replace(/^ws/, 'http'), apiKey, apiSecret, { requestTimeout: 10 }), recording, ask)
  return {
    publicUrl, isLocal, recorder,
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
      // Le service d'enregistrement compte comme une personne : ce n'en est pas une
      return people?.filter(({ kind }) => kind !== EGRESS_KIND).map(({ identity, tracks }) => {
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
        const { id, event, room, participant, createdAt, egressInfo } = await receiver.receive(body, signature)
        const name = room?.name || egressInfo?.roomName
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

/** Où le service écrit, vu de son conteneur. */
const OUTPUT = '/sons'
const RUNNING = [EgressStatus.EGRESS_STARTING, EgressStatus.EGRESS_ACTIVE, EgressStatus.EGRESS_ENDING]
function createRecorder(service: EgressClient, { folder, healthUrl }: NonNullable<LivekitOptions['recording']>, ask: <T>(work: Promise<T>) => Promise<T | null>): Recorder {
  const getFileName = (id: string) => `${id}.mp3`
  return {
    folder, getFileName,
    async check() {
      await access(folder, constants.W_OK | constants.R_OK)
      const answer = await fetch(healthUrl, { signal: AbortSignal.timeout(3000) })
      // Lève une erreur si la salle et l'enregistrement ne se parlent pas
      await service.listEgress({ active: true })
      return answer.ok
    },
    async start(room, id) {
      // 64 kbit/s : une voix claire, et 30 Mo par heure au lieu de 60.
      // Sans mise en page : le son est pris directement dans la salle, sans navigateur caché
      const job = await ask(service.startRoomCompositeEgress(room, new EncodedFileOutput({ filepath: `${OUTPUT}/${getFileName(id)}`, fileType: EncodedFileType.MP3, disableManifest: true }), { audioOnly: true, encodingOptions: new EncodingOptions({ audioBitrate: 64 }) }))
      if (!job) throw new RoomsDown()
      return job.egressId
    },
    async stop(job) {
      try {
        await service.stopEgress(job)
      }
      catch (error) {
        // Déjà arrêté, ou inconnu : c'est ce qu'on voulait
        if (!(error instanceof TwirpError && (error.status === 404 || error.status === 412))) throw new RoomsDown()
      }
    },
    async read(job) {
      const [info] = await ask(service.listEgress({ egressId: job })) ?? []
      if (!info) return 'failed'
      // Arrêté par la limite de durée : ce qui est enregistré est bon
      return RUNNING.includes(info.status) ? 'running' : info.status === EgressStatus.EGRESS_COMPLETE || info.status === EgressStatus.EGRESS_LIMIT_REACHED ? 'done' : 'failed'
    },
    async list() {
      return (await ask(service.listEgress({ active: true })) ?? []).map(({ egressId, roomName }) => ({ id: egressId, room: roomName }))
    },
  }
}
