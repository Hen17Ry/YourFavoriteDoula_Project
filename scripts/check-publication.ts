import { getPublicationIssues } from './publication'

/** « pnpm check:publication » : échoue tant qu'un contenu manque, est fictif ou n'est pas relu. */
const issues = getPublicationIssues()
const titles = { missing: 'Manquants', fictional: 'Provisoires ou fictifs', unreviewed: 'Non relus' }

for (const [kind, title] of Object.entries(titles)) {
  const list = issues.filter(issue => issue.kind === kind)
  if (list.length) console.log(`\n${title} (${list.length})\n${list.map(({ label, detail }) => `  - ${label} : ${detail}`).join('\n')}`)
}
console.log(issues.length
  ? `\nPublication refusée : ${issues.length} contenus à régler. Le site reste en « noindex ». Voir docs/contenus-a-fournir.md.`
  : '\nPublication possible : tous les contenus sont fournis et relus.')
process.exitCode = issues.length ? 1 : 0
