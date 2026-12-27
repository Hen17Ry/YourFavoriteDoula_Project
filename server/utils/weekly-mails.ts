import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import type { Mail } from './mail'
import { buildMail, hello } from './mail-templates'
import type { MailBlock } from './mail-templates'
import type { WeeklyContent } from './weekly-rules'

/**
 * Objet et aperçu toujours les mêmes : ils se lisent sur un écran verrouillé. Null : l'invitation d'après la date prévue.
 * L'en-tête laisse la messagerie proposer son propre bouton « Se désabonner » (RFC 8058) : elle envoie un POST, qu'un
 * outil qui visite les liens n'envoie pas. Le lien écrit dans le message ouvre une page, avec un bouton.
 */
export function buildWeeklyMail({ to, firstName, content, token, siteUrl }: { to: string, firstName: string, content: WeeklyContent | null, token: string, siteUrl: string }): Mail {
  const t = mails.weekly
  const blocks: MailBlock[] = content
    ? [hello(firstName), { title: content.title }, ...content.body.split(/\n+/), ...content.action ? [{ note: content.action }] : [], ...content.link ? [{ link: `${siteUrl}${content.link}`, button: t.button }] : []]
    : [hello(firstName), ...t.passed, { link: `${siteUrl}/espace/compte`, button: t.passedButton }, t.passedEnd]
  blocks.push({ small: t.stop, link: `${siteUrl}/arret-messages#${token}`, label: t.stopLink })
  return {
    ...buildMail(to, t.subject, blocks, t.preview),
    headers: { 'List-Unsubscribe': `<${siteUrl}/api/messages/unsubscribe?jeton=${token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }
}
