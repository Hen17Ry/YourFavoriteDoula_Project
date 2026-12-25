import fr from '../../i18n/locales/fr.json'
import type { Mail } from './mail'

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`)

/** E-mail de connexion. Aucune image distante : rien ne dit qu'il a été ouvert. */
export function buildLoginMail({ to, firstName, link, code }: { to: string, firstName: string, link: string, code: string }): Mail {
  const t = fr.mail.login
  const hello = t.hello.replace('{name}', firstName)
  const spacedCode = `${code.slice(0, 3)} ${code.slice(3)}`

  const text = [hello, `${t.link}\n${link}`, `${t.code}\n${spacedCode}`, t.expires, t.secret, t.ignore, fr.home.title].join('\n\n')

  const p = (content: string, style = '') => `<p style="margin:0 0 20px;${style}">${content}</p>`
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.subject}</title></head>
<body style="margin:0;padding:24px 12px;background:#f4b4c3;color:#3a2e4a;font:17px/1.5 Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fffbf6;border-bottom:12px solid #ec93ab"><tr><td style="padding:32px 24px;color:#3a2e4a">
${p(fr.home.title, 'font-weight:bold')}
${p(escapeHtml(hello), 'font-size:24px;font-weight:bold')}
${p(t.link)}
${p(`<a href="${link}" style="display:inline-block;padding:16px 28px;background:#3a2e4a;color:#fffbf6;font-weight:bold;text-decoration:none">${t.button}</a>`)}
${p(t.code, 'margin-bottom:8px')}
${p(spacedCode, 'font-size:34px;font-weight:bold;letter-spacing:4px')}
${p(t.expires)}
${p(t.secret, 'padding:12px 16px;background:#fbebbe;font-weight:bold')}
${p(t.ignore, 'margin:0')}
</td></tr></table></td></tr></table></body></html>`
  return { to, subject: t.subject, text, html }
}
