import { refreshMailTexts } from '../utils/mail-texts'
import { usePrisma } from '../utils/prisma'

/** Les textes d'e-mails changés par l'administrateur : lus au démarrage, puis chaque minute. Le worker les relit avant chaque envoi. */
export default defineNitroPlugin((nitro) => {
  const refresh = () => refreshMailTexts(usePrisma(), true).catch(() => {})
  void refresh()
  const timer = setInterval(refresh, 60_000)
  timer.unref()
  nitro.hooks.hook('close', () => clearInterval(timer))
})
