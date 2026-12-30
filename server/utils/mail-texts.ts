import type { PrismaClient } from '../../prisma/generated/client'
import source from '../../i18n/mails/fr.json' with { type: 'json' }
import { recordEvent } from './journal'

/**
 * Les textes de tous les e-mails. Ceux du code, remplacés par ceux que l'administrateur a changés (table mail_texts). Le même
 * objet reste en mémoire et se met à jour sur place : un modèle le lit au moment d'écrire l'e-mail.
 */
export const mails: typeof source = structuredClone(source)

/** Connexion, sécurité, pause et urgences ne se changent que dans le code : une phrase en moins y serait dangereuse. */
const GROUPS = ['call', 'callDoula', 'agenda', 'sale', 'waiting', 'doulaChanged', 'workGiven', 'workTaken', 'invitation', 'reviewerInvitation', 'accessEnded', 'weekly'] as const
const LOCKED = /^weekly\.passed|^waiting\.urgent$|(?:^|\.)(?:secret|ignore|notYou|expires|zone|stop|stopLink)$/
type Tree = { [key: string]: string | string[] | Tree }

function listLeaves(tree: Tree, path: string): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]): [string, string][] => {
    const at = `${path}.${key}`
    if (typeof value === 'string') return [[at, value]]
    return Array.isArray(value) ? [] : listLeaves(value, at)
  })
}
/** Chaque texte modifiable, avec celui du code. */
const EDITABLE = new Map(GROUPS.flatMap(group => listLeaves((source as Tree)[group] as Tree, group)).filter(([key]) => !LOCKED.test(key)))

const getSlots = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort()
const isSubject = (key: string) => /(?:^|\.)(?:subject|soloSubject)(?:\.|$)/.test(key)
const isButton = (key: string) => /button$/i.test(key)
export const getMaxLength = (key: string) => isSubject(key) ? 80 : isButton(key) ? 40 : 600

export type MailTextProblem = 'slots' | 'link' | 'subject' | 'long' | 'characters'
/** Null : ce texte peut partir. Les mêmes mots entre accolades, aucun lien, et un objet que quelqu'un d'autre peut lire. */
export function checkMailText(key: string, text: string): MailTextProblem | null {
  const original = EDITABLE.get(key)
  if (original === undefined) return 'characters'
  if (!text.trim() || /[\p{C}<>]/u.test(text)) return 'characters'
  if (text.length > getMaxLength(key)) return 'long'
  if (getSlots(text).join() !== getSlots(original).join()) return 'slots'
  if (/https?:|www\.|\S@\S|\b[\w-]+\.(?:com|fr|ch|be|net|org|io|co)\b/i.test(text)) return 'link'
  return isSubject(key) && /doula|grossesse|enceinte|b[ée]b[ée]|accouche|naissance/i.test(text) ? 'subject' : null
}

function write(key: string, text: string): void {
  const path = key.split('.'), last = path.pop()!
  const parent = path.reduce((tree, name) => tree[name] as Tree, mails as Tree)
  parent[last] = text
}

let readAt = 0
/** Relit la base, au plus toutes les dix secondes. Base en panne : les derniers textes connus partent. */
export async function refreshMailTexts(db: PrismaClient, force = false): Promise<void> {
  if (!force && Date.now() - readAt < 10_000) return
  readAt = Date.now()
  const rows = new Map((await db.mailText.findMany({ select: { key: true, text: true } })).map(({ key, text }) => [key, text]))
  // Un texte gardé que le code n'accepte plus, après une mise à jour, laisse la place à celui du code
  for (const [key, original] of EDITABLE) write(key, rows.has(key) && !checkMailText(key, rows.get(key)!) ? rows.get(key)! : original)
}

export async function listMailTexts(db: PrismaClient) {
  const rows = new Map((await db.mailText.findMany()).map(({ key, ...row }) => [key, row]))
  return [...EDITABLE].map(([key, original]) => ({ key, original, text: rows.get(key)?.text ?? original, changedAt: rows.get(key)?.updatedAt ?? null, max: getMaxLength(key) }))
}

/** `text` null : revient au texte du code. Le journal note lequel, jamais ce qui est écrit. */
export async function saveMailText(db: PrismaClient, actorId: string, key: string, text: string | null): Promise<'done' | 'unknown' | MailTextProblem> {
  if (!EDITABLE.has(key)) return 'unknown'
  const clean = text?.trim() ?? null
  const problem = clean === null ? null : checkMailText(key, clean)
  if (problem) return problem
  await db.$transaction(async (tx) => {
    if (clean === null || clean === EDITABLE.get(key)) await tx.mailText.deleteMany({ where: { key } })
    else await tx.mailText.upsert({ where: { key }, create: { key, text: clean }, update: { text: clean } })
    await recordEvent(tx, { actorId, action: clean === null ? 'mail_reset' : 'mail_updated', details: { content: key } })
  })
  await refreshMailTexts(db, true)
  return 'done'
}
