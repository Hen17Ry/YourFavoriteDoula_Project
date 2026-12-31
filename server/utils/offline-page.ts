import text from '../../i18n/pages/hors-connexion.fr.json' with { type: 'json' }
import type { AlertPage } from './contents/alert'
import { sha256 } from './crypto'

const listCountries = (numbers: AlertPage) => [...numbers.countries, { id: 'autre', name: numbers.other.name }]
/** Pays proposé d'après le fuseau de l'appareil, comme sur /signes-alerte. */
const ZONES = { 'Europe/Paris': 'fr', 'Europe/Brussels': 'be', 'Europe/Zurich': 'ch', 'America/Toronto': 'qc', 'America/Montreal': 'qc' }

const getStyle = (numbers: AlertPage) => `*{box-sizing:border-box}body{margin:0;background:#fffbf6;color:#3a2e4a;font:500 1.125rem/1.5 Arial,Helvetica,sans-serif}
main{max-width:42rem;margin:0 auto;padding:1.5rem 1.25rem 3rem}h1{margin:0;font-size:2rem;line-height:1.15}p{margin:.75rem 0 0}
.off{padding:.875rem 1rem;background:#cfe0f2;border-left:4px solid #3a2e4a}fieldset{min-width:0;margin:1.25rem 0 0;padding:0;border:0}legend{padding:0;font-weight:700}
input{position:absolute;width:2.75rem;height:2.75rem;margin:.5rem 0 0;opacity:0;pointer-events:none}label{display:inline-flex;align-items:center;min-height:2.75rem;margin:.5rem .5rem 0 0;padding:.25rem .875rem;border:2px solid #3a2e4a;font-weight:700;cursor:pointer}
input:checked+label{background:#3a2e4a;color:#fffbf6}input:focus-visible+label,a:focus-visible{outline:3px solid #3a2e4a;outline-offset:3px}
ul{margin:1rem 0 0;padding:0;list-style:none}li+li{margin-top:.5rem}.panel{display:none}.all{display:block}input:checked~.all{display:none}
${listCountries(numbers).map(({ id }) => `#pays-${id}:checked~.${id}`).join(',')}{display:block}
.number{display:flex;align-items:center;gap:1rem;min-height:3.75rem;padding:.5rem 1rem;background:#3a2e4a;color:#fffbf6;text-decoration:none;line-height:1.3}.number strong{flex:none;min-width:4rem;font-size:1.875rem}
nav{display:grid;gap:.25rem;margin-top:1.5rem}nav a{display:inline-flex;align-items:center;min-height:2.75rem;color:inherit;font-weight:700;text-underline-offset:5px}`

const escape = (value: string) => value.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`)
const call = ({ number, tel, label, sms }: { number: string, tel: string, label: string, sms?: boolean }) =>
  `<li><a class="number" href="${sms ? 'sms' : 'tel'}:${escape(tel)}"><strong>${escape(number)}</strong> <span>${escape(label)}</span></a></li>`

/** Une page complète en un seul fichier : aucun script, aucune image, aucune donnée de la personne. Elle marche sans connexion. */
export const buildNumbersPage = (nonce: string, numbers: AlertPage) => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(text.title)}</title><style nonce="${nonce}">${getStyle(numbers)}</style></head>
<body><main><h1>${escape(text.title)}</h1><p class="off" id="off" hidden>${escape(text.offline)}</p><p><strong>${escape(text.lead)}</strong></p>
<fieldset><legend>${escape(text.country)}</legend>
${listCountries(numbers).map(({ id, name }) => `<input type="radio" name="pays" id="pays-${id}" autocomplete="off"><label for="pays-${id}">${escape(name)}</label>`).join('\n')}
<ul class="all">${numbers.all.map(({ number, tel, country }) => call({ number, tel, label: country })).join('')}</ul>
${numbers.countries.map(({ id, urgent }) => `<ul class="panel ${id}">${urgent.map(({ number, tel, sms, text }) => call({ number, tel, sms, label: text })).join('')}</ul>`).join('\n')}
<p class="panel autre">${escape(numbers.other.text)}</p></fieldset>
<p>${escape(text.doula)}</p><nav><a href="/signes-alerte">${escape(text.signs)}</a><a href="/espace">${escape(text.back)}</a></nav></main></body></html>`

/**
 * Le service worker fait deux choses : montrer la page des numéros quand la connexion manque, et une notification dont le
 * texte est toujours le même. Il ne garde qu'une page publique. Il ne lit, ne garde et ne sert aucune autre réponse.
 */
export function buildServiceWorker(numbers: AlertPage): string {
  const body = `
const PAGE = '/numeros'
const ZONES = ${JSON.stringify(ZONES)}
const NOTICE = ${JSON.stringify({ title: 'Vous avez un rappel dans YourFavoriteDoula' })}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const response = await fetch(PAGE, { cache: 'reload', credentials: 'omit' })
    if (!response.ok) throw new Error('page absente')
    await (await caches.open(CACHE)).put(PAGE, response)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name)
    await self.clients.claim()
  })())
})

async function showNumbers() {
  const saved = await (await caches.open(CACHE)).match(PAGE)
  if (!saved) return Response.error()
  const country = ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone]
  let html = (await saved.text()).replace('id="off" hidden', 'id="off"')
  if (country) html = html.replace('id="pays-' + country + '"', 'id="pays-' + country + '" checked')
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': saved.headers.get('Content-Security-Policy') }
  return new Response(html, { headers })
}

// Seulement l'ouverture d'une page. Le reste passe sans être vu.
self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate' && event.request.method === 'GET') event.respondWith(fetch(event.request).catch(showNumbers))
})

// Le contenu reçu, s'il y en avait un, n'est jamais lu.
self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification(NOTICE.title, { tag: 'rappel', lang: 'fr' }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // L'accueil de chacune : cette page y mène une personne connectée, mère ou doula
  event.waitUntil(self.clients.openWindow('/connexion'))
})
`
  // Une page ou un script changé donne un autre nom : l'ancienne copie disparaît
  return `const CACHE = 'numeros-${sha256(body + buildNumbersPage('', numbers)).slice(0, 12)}'\n${body}`
}
