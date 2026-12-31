import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

const seconds = z.number().int().min(0)
const schema = z.object({ resultat: z.enum(['bon', 'mauvais']), fin: seconds, derniereBonne: seconds, octets: seconds, copie: z.string() })

/** Ce que la dernière sauvegarde a écrit : deploiement/sauvegarde/sauvegarder.sh. Null : pas sur un serveur, ou aucune encore. */
export async function readBackup(folder: string | undefined) {
  if (!folder) return null
  try {
    const { resultat, fin, derniereBonne, octets, copie } = schema.parse(JSON.parse(await readFile(join(folder, 'sauvegarde.json'), 'utf8')))
    const copy = copie === 'faite' ? 'done' as const : copie === 'aucune' ? 'none' as const : 'failed' as const
    return { isGood: resultat === 'bon', at: new Date(fin * 1000), lastGood: derniereBonne ? new Date(derniereBonne * 1000) : null, bytes: octets, copy }
  }
  catch {
    return null
  }
}

const alertsSchema = z.array(z.object({ labels: z.object({ alertname: z.string() }) }))
/** Alertes en cours, par leur nom technique. Null : le suivi ne répond pas. */
export async function readAlerts(url: string | undefined, fetcher: typeof fetch = fetch): Promise<string[] | null> {
  if (!url) return null
  try {
    const response = await fetcher(`${url}/api/v2/alerts?active=true&silenced=false&inhibited=false`, { signal: AbortSignal.timeout(2000) })
    if (!response.ok) return null
    return [...new Set(alertsSchema.parse(await response.json()).map(({ labels }) => labels.alertname))]
  }
  catch {
    return null
  }
}
