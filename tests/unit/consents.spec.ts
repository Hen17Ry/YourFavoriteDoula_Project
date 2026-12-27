import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import fr from '../texts'
import { CONSENT_VERSIONS } from '../../shared/utils/consents'

const mark = (...texts: string[]) => createHash('sha256').update(texts.join('\n')).digest('hex').slice(0, 12)
const { journey, data, notebook } = fr.account

/** Une phrase changée sans nouvelle version fausserait la preuve de ce qui a été accepté. */
describe('textes d\'accord', () => {
  it.each([
    ['HEALTH_DATA', 'sante-3', mark(journey.why, journey.consent, journey.weekly, journey.weeklyMail, journey.weeklyPush, journey.weeklyNone), '44c09425e7ed'],
    ['MARKETING', 'informations-1', mark(data.marketing, data.marketingHelp), 'e98a4136d285'],
    ['NOTEBOOK', 'carnet-1', mark(notebook.why, notebook.who, notebook.consent, notebook.withdraw), '9fb36e54ccb6'],
  ] as const)('%s : le texte affiché est celui de la version %s', (type, version, current, expected) => {
    expect(CONSENT_VERSIONS[type]).toBe(version)
    expect(current, 'texte modifié : changer aussi CONSENT_VERSIONS').toBe(expected)
  })
})
