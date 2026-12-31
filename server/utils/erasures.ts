import type { Redis } from 'ioredis'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { deleteAccount } from './accounts'

/** Une suppression reste connue plus longtemps que la plus ancienne sauvegarde (GARDE_JOURS + 30 dans « deploiement/sauvegarde »). */
export const ERASURE_LIFE = 120 * 24 * 60 * 60_000

/** Dans la même transaction que la suppression. Le numéro ne mène plus à personne. */
export const noteErasure = (tx: Prisma.TransactionClient, userId: string) => tx.accountErasure.createMany({ data: [{ userId }], skipDuplicates: true })

export const purgeErasures = (db: PrismaClient, now = new Date()) => db.accountErasure.deleteMany({ where: { erasedAt: { lt: new Date(now.getTime() - ERASURE_LIFE) } } })

/**
 * Après la restauration d'une ancienne sauvegarde : les comptes supprimés depuis le sont de nouveau, par le même chemin que d'habitude.
 * `failed` : à regarder à la main, par exemple une doula qui a encore des clientes dans cette sauvegarde.
 */
export async function replayErasures(db: PrismaClient, redis: Redis, ids: string[]): Promise<{ erased: number, absent: number, failed: number }> {
  const done = { erased: 0, absent: 0, failed: 0 }
  for (const id of new Set(ids)) {
    if (!await db.user.findUnique({ where: { id }, select: { id: true } })) {
      done.absent++
      // La liste survit elle aussi à la prochaine restauration
      await noteErasure(db, id)
      continue
    }
    await deleteAccount(db, redis, id).then(() => done.erased++, () => done.failed++)
  }
  return done
}
