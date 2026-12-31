import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import { mails } from './mail-texts'
import { formatMoment, getZoneCity } from '../../shared/utils/zones'
import type { Mail } from './mail'

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`)
const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`

export type MailBlock = string | { title: string } | { link: string, button: string } | { links: { link: string, label: string }[] } | { code: string } | { note: string } | { small: string, link: string, label: string }

const END = '</td></tr></table></td></tr></table></body></html>'

/** Une seule mise en page, en texte et en HTML. Aucune image distante : rien ne dit que l'e-mail a été ouvert. */
export function buildMail(to: string, subject: string, blocks: MailBlock[], preview?: string): Mail {
  const text = [...blocks.map((block) => {
    if (typeof block === 'string') return block
    if ('title' in block) return block.title
    if ('small' in block) return `${block.small} ${block.link}`
    if ('links' in block) return block.links.map(({ link, label }) => `${label} : ${link}`).join('\n')
    if ('link' in block) return block.link
    return 'code' in block ? spaced(block.code) : block.note
  }), fr.home.title].join('\n\n')

  const p = (content: string, style = '') => `<p style="margin:0 0 20px;${style}">${content}</p>`
  const body = blocks.map((block) => {
    if (typeof block === 'string') return p(escapeHtml(block))
    if ('title' in block) return p(escapeHtml(block.title), 'font-size:24px;font-weight:bold')
    if ('small' in block) return p(`${escapeHtml(block.small)} <a href="${escapeHtml(block.link)}" style="color:#3a2e4a">${escapeHtml(block.label)}</a>`, 'font-size:15px')
    if ('links' in block) return p(block.links.map(({ link, label }) => `<a href="${escapeHtml(link)}" style="display:inline-block;margin:0 20px 0 0;padding:10px 0;color:#3a2e4a;font-weight:bold">${escapeHtml(label)}</a>`).join(' '))
    if ('link' in block) return p(`<a href="${escapeHtml(block.link)}" style="display:inline-block;padding:16px 28px;background:#3a2e4a;color:#fffbf6;font-weight:bold;text-decoration:none">${escapeHtml(block.button)}</a>`)
    if ('code' in block) return p(spaced(block.code), 'font-size:34px;font-weight:bold;letter-spacing:4px')
    return p(escapeHtml(block.note), 'padding:12px 16px;background:#fbebbe;font-weight:bold')
  }).join('\n')
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f4b4c3;color:#3a2e4a;font:17px/1.5 Arial,Helvetica,sans-serif">${preview ? `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}${'&#8199;&#847; '.repeat(80)}</div>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fffbf6;border-bottom:12px solid #ec93ab"><tr><td style="padding:32px 24px 12px;color:#3a2e4a">
${p(fr.home.title, 'font-weight:bold')}
${body}
${END}`
  return { to, subject, text, html }
}

/** Une dernière ligne, discrète, avec un lien. */
export const addFooter = (mail: Mail, { text, link, label }: { text: string, link: string, label: string }): Mail => ({
  ...mail,
  text: `${mail.text}\n\n${text} ${link}`,
  html: mail.html.slice(0, -END.length) + `<p style="margin:0 0 20px;padding-top:16px;border-top:1px solid #d9ccd9;font-size:15px">${escapeHtml(text)} <a href="${escapeHtml(link)}" style="color:#3a2e4a">${escapeHtml(label)}</a></p>\n${END}`,
})

/** Remplace {mot} par sa valeur. Une valeur n'est jamais relue : elle ne peut pas en appeler une autre. */
export const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all)
export const hello = (firstName: string) => ({ title: fill(mails.hello, { name: firstName }) })

export function buildLoginMail({ to, firstName, link, code }: { to: string, firstName: string, link: string, code: string }): Mail {
  const t = mails.login
  return buildMail(to, t.subject, [hello(firstName), t.link, { link, button: t.button }, t.code, { code }, t.expires, { note: t.secret }, t.ignore])
}

/** Confirme l'adresse d'un compte gratuit. `known` : elle a déjà un compte, et ce message lui propose d'y entrer. L'écran, lui, ne le dit jamais. */
export function buildSignupMail({ to, firstName, link, code, known }: { to: string, firstName: string, link: string, code: string, known: boolean }): Mail {
  const t = mails.signup, own = known ? t.known : t.fresh
  return buildMail(to, own.subject, [hello(firstName), own.text, { link, button: own.button }, mails.login.code, { code }, mails.login.expires, { note: mails.login.secret }, own.ignore])
}

/** Confirme l'adresse et réserve l'heure gardée. L'heure n'est pas écrite : elle peut encore changer avant la confirmation. */
export function buildBookingMail({ to, firstName, link, code, known }: { to: string, firstName: string, link: string, code: string, known: boolean }): Mail {
  const t = mails.booking
  return buildMail(to, t.subject, [hello(firstName), known ? t.textKnown : t.text, { link, button: t.button }, mails.login.code, { code }, mails.login.expires, { note: mails.login.secret }, t.ignore])
}

/** Code pour confirmer son identité dans « Mon compte ». */
export function buildIdentityMail({ to, firstName, code }: { to: string, firstName: string, code: string }): Mail {
  const t = mails.identity
  return buildMail(to, t.subject, [hello(firstName), t.code, { code }, t.expires, { note: t.secret }, t.ignore])
}

/** Vers la nouvelle adresse. Sans prénom : une faute de frappe peut l'envoyer à quelqu'un d'autre. */
export function buildEmailChangeMail({ to, link }: { to: string, link: string }): Mail {
  const t = mails.emailChange
  return buildMail(to, t.subject, [{ title: t.hello }, t.link, { link, button: t.button }, t.expires, t.ignore])
}

export type Notice = 'emailChanged' | 'twoFactorEnabled' | 'twoFactorDisabled' | 'recoveryCodeUsed' | 'twoFactorReset'

/** Informe d'un changement de sécurité. Aucun lien : ce serait un modèle pour un faux message. */
export function buildNoticeMail(to: string, firstName: string, notice: Notice): Mail {
  const { subject, text } = mails.notices[notice]
  return buildMail(to, subject, [hello(firstName), text, { note: mails.notices.notYou }])
}

/** Lien personnel vers la première connexion d'une doula. */
export function buildInvitationMail({ to, firstName, link }: { to: string, firstName: string, link: string }): Mail {
  const t = mails.invitation
  return buildMail(to, t.subject, [hello(firstName), t.text, { link, button: t.button }, t.steps, t.expires, { note: t.secret }, t.ignore])
}

/** À une mère : une autre doula prend la suite. */
export function buildDoulaChangedMail({ to, firstName, siteUrl }: { to: string, firstName: string, siteUrl: string }): Mail {
  const t = mails.doulaChanged
  return buildMail(to, t.subject, [hello(firstName), t.text, t.same, t.messages, { link: `${siteUrl}/espace`, button: t.button }])
}

/** Relecture des contenus. Le texte n'est jamais nommé : le détail se lit dans l'espace, après la connexion. */
export function buildReviewMail(kind: 'REVIEW_ASKED' | 'REVIEW_DONE' | 'REVIEW_OLD' | 'REVIEWER_ADDED', { to, firstName, role, siteUrl }: { to: string, firstName: string, role: string, siteUrl: string }): Mail {
  const t = mails.review[kind], path = kind === 'REVIEWER_ADDED' ? '/admin/doulas/relecteurs' : { REVIEWER: '/relecture', DOULA: '/doula/profil' }[role] ?? '/admin/publication'
  return buildMail(to, t.subject, [hello(firstName), t.text, { link: `${siteUrl}${path}`, button: t.button }])
}
export function buildReviewerInvitationMail({ to, firstName, link }: { to: string, firstName: string, link: string }): Mail {
  const t = mails.reviewerInvitation
  return buildMail(to, t.subject, [hello(firstName), t.text, { link, button: t.button }, t.steps, t.expires, { note: t.secret }, t.ignore])
}

/** À une doula : une cliente a mis son parcours en pause. Ni qui, ni pourquoi : la suite se lit dans son espace. */
export function buildClientPausedMail({ to, firstName, siteUrl }: { to: string, firstName: string, siteUrl: string }): Mail {
  const t = mails.clientPaused
  return buildMail(to, t.subject, [hello(firstName), ...t.text, { link: `${siteUrl}/doula/mamans`, button: t.button }])
}

/** À une doula : un groupe ou une cliente lui est confié. Le détail se lit dans son espace. */
export function buildWorkGivenMail({ to, firstName, siteUrl }: { to: string, firstName: string, siteUrl: string }): Mail {
  const t = mails.workGiven
  return buildMail(to, t.subject, [hello(firstName), t.text, { link: `${siteUrl}/doula/mamans`, button: t.button }])
}

/** À une doula : un groupe ou une cliente ne lui est plus confié. */
export function buildWorkTakenMail({ to, firstName, siteUrl }: { to: string, firstName: string, siteUrl: string }): Mail {
  const t = mails.workTaken
  return buildMail(to, t.subject, [hello(firstName), t.text, { link: `${siteUrl}/doula/mamans`, button: t.button }])
}

/** À un administrateur : une vente demande une décision. Sans détail : le message ne nomme personne. */
export function buildSaleAttentionMail({ to, firstName, siteUrl }: { to: string, firstName: string, siteUrl: string }): Mail {
  const t = mails.saleAttention
  return buildMail(to, t.subject, [hello(firstName), t.text, { link: `${siteUrl}/admin/ventes?etat=todo`, button: t.button }])
}

/** À un administrateur : un paiement est contesté. La date limite, et rien sur la cliente. */
export function buildDisputeMail({ to, firstName, timezone, dueAt, siteUrl }: { to: string, firstName: string, timezone: string, dueAt: Date | null, siteUrl: string }): Mail {
  const t = mails.saleDisputed
  return buildMail(to, t.subject, [hello(firstName), t.text, dueAt ? fill(t.until, { until: `${formatMoment(dueAt.getTime(), timezone)}, heure de ${getZoneCity(timezone)}` }) : t.noDate, { link: `${siteUrl}/admin/ventes?etat=todo`, button: t.button }, t.end])
}

/** À une doula dont l'accès vient de s'arrêter. */
export function buildDisabledMail({ to, firstName }: { to: string, firstName: string }): Mail {
  const t = mails.accessEnded
  return buildMail(to, t.subject, [hello(firstName), t.text, t.kept, t.question])
}
