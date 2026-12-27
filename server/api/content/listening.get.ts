import { readListening } from '../../utils/contents/published'
import { usePrisma } from '../../utils/prisma'

/** Public : seulement ce qui est publié. Répond même si la base est arrêtée. */
export default defineEventHandler(() => readListening(usePrisma()))
