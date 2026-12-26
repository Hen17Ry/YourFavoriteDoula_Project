import { z } from 'zod'
import { FORMATS } from '../../../../shared/utils/program'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { parseModuleText } from '../../../utils/module-text'
import { usePrisma } from '../../../utils/prisma'
import { savePosition } from '../../../utils/program'
import { requireModule, slugSchema } from '../../../utils/program-input'

const DAY = 24 * 60 * 60_000
const schema = z.strictObject({
  slug: slugSchema,
  kind: z.enum(FORMATS),
  /** Secondes, ou numéro de la partie du texte. */
  position: z.number().int().min(0).max(24 * 60 * 60),
  /** Âge de cette position, en millisecondes : l'horloge du téléphone peut être fausse, pas la durée écoulée. */
  age: z.number().int().min(0).max(7 * DAY),
})

/** Garde l'endroit où elle s'est arrêtée. Toujours pour son propre compte : aucun identifiant n'est accepté. */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER')
  const { slug, kind, position, age } = await readInput(event, schema)
  const recordedAt = new Date(Date.now() - age)
  return orUnavailable(async () => {
    await enforceLimit(event, 'progressByUser', auth.userId)
    const { id, content } = await requireModule(event, auth, slug)
    const last = kind === 'text' ? Math.max(0, parseModuleText(content.body).length - 1) : (kind === 'video' ? content.videoSeconds : content.audioSeconds) ?? position
    await savePosition(usePrisma(), auth.userId, id, { kind, position: Math.min(position, last), recordedAt })
    return { ok: true }
  })
})
