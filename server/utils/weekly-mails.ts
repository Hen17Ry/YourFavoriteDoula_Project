import { mails } from './mail-texts'
import type { Mail } from './mail'
import { buildMail, hello } from './mail-templates'
import type { MailBlock } from './mail-templates'

/**
 * Toujours les mêmes mots : le message, lui, se lit dans l'espace, car le service d'envoi garde une copie de chaque e-mail. `hasMessage`
 * faux : l'invitation d'après la date prévue.
 * L'en-tête laisse la messagerie proposer son propre bouton « Se désabonner » (RFC 8058) : elle envoie un POST, qu'un
 * outil qui visite les liens n'envoie pas. Le lien écrit dans le message ouvre une page, avec un bouton.
 */
export function buildWeeklyMail({ to, firstName, hasMessage, token, siteUrl }: { to: string, firstName: string, hasMessage: boolean, token: string, siteUrl: string }): Mail {
  const t = mails.weekly
  const blocks: MailBlock[] = hasMessage
    ? [hello(firstName), t.text, { link: `${siteUrl}/espace`, button: t.button }]
    : [hello(firstName), ...t.passed, { link: `${siteUrl}/espace/compte`, button: t.passedButton }, t.passedEnd]
  blocks.push({ small: t.stop, link: `${siteUrl}/arret-messages#${token}`, label: t.stopLink })
  return {
    ...buildMail(to, t.subject, blocks, t.preview),
    headers: { 'List-Unsubscribe': `<${siteUrl}/api/messages/unsubscribe?jeton=${token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }
}
