import type { PrismaClient } from './generated/client'
import { WEEKS } from '../server/utils/weekly-rules'

/** Un texte d'exemple par semaine : il montre la longueur, et rien d'autre. « À VALIDER » l'empêche de sortir de cette machine. */
const SAMPLE = {
  body: 'Ce message est un exemple. Il montre la place d\'une seule idée, en trois phrases courtes. Le vrai texte sera écrit par la doula, puis relu par un soignant.',
  action: 'À VALIDER : une seule petite chose à faire, si tu en as envie.',
  link: '/espace/programme',
}

/** Ne touche jamais un texte déjà écrit. */
export async function seedWeekly(db: PrismaClient): Promise<void> {
  for (const [stage, { from, to }] of Object.entries(WEEKS) as [keyof typeof WEEKS, { from: number, to: number }][]) {
    for (let week = from; week <= to; week++) {
      await db.weeklyMessage.upsert({ where: { stage_week: { stage, week } }, update: {}, create: { stage, week, translations: { create: { locale: 'FR', title: 'À VALIDER : l\'idée de la semaine', ...SAMPLE } } } })
    }
  }
}
