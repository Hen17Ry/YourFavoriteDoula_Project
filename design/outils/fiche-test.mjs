import { chromium } from '@playwright/test'

/** Fiche PDF de test : des lignes vides à remplir, et aucun conseil. */
const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent(`<!doctype html><html lang="fr"><title>Fiche de test</title><style>
body { font: 14pt sans-serif; color: #3a2e4a } h1 { font-size: 26pt } p { margin: 0 0 14pt } .line { height: 30pt; border-bottom: 1.5pt solid #3a2e4a }
</style><h1>Fiche de test</h1><p>À VALIDER : la vraie fiche sera écrite par la doula et relue par un soignant.</p>${'<div class="line"></div>'.repeat(12)}</html>`)
await page.pdf({ path: process.argv[2], format: 'A4', margin: { top: '2cm', bottom: '2cm', left: '2cm', right: '2cm' }, tagged: true })
await browser.close()
