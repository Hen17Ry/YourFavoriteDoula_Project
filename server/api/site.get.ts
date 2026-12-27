import { readSections } from '../utils/contents/published'
import { usePrisma } from '../utils/prisma'
import { readSite } from '../utils/settings'

/** Ce que les pages publiques écrivent : prix, adresse de contact et durée de conservation. Répond même si la base est arrêtée. */
export default defineEventHandler(async () => ({ ...await readSite(usePrisma()), ...await readSections(usePrisma()) }))
