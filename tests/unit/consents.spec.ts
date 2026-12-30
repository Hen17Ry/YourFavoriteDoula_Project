import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import fr from '../texts'
import { CONSENT_VERSIONS } from '../../shared/utils/consents'

const mark = (...texts: string[]) => createHash('sha256').update(texts.join('\n')).digest('hex').slice(0, 12)
const { journey, data, notebook } = fr.account

/** Une phrase changée sans nouvelle version fausserait la preuve de ce qui a été accepté. */
describe('textes d\'accord', () => {
  it.each([
    ['HEALTH_DATA', 'sante-4', mark(journey.why, journey.consent, journey.weekly, journey.weeklyMail, journey.weeklyPush, journey.weeklyNone), 'eacd0d5ee5e6'],
    ['MARKETING', 'informations-2', mark(data.marketing, data.marketingHelp), 'dcbd2daacc0a'],
    ['NOTEBOOK', 'carnet-2', mark(notebook.why, notebook.who, notebook.consent, notebook.withdraw), '4ad641b64865'],
  ] as const)('%s : le texte affiché est celui de la version %s', (type, version, current, expected) => {
    expect(CONSENT_VERSIONS[type]).toBe(version)
    expect(current, 'texte modifié : changer aussi CONSENT_VERSIONS').toBe(expected)
  })
})
