import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { noteSchema, personSchema } from '../../../utils/contents/clean'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { addTestimonial } from '../../../utils/testimonials'

const schema = z.strictObject({
  author: personSchema.pipe(z.string().min(1).max(40)), text: noteSchema.pipe(z.string().max(700)),
  /** Date de l'accord écrit : sans elle, l'avis n'entre pas. */
  agreedOn: z.iso.date().refine(day => Date.parse(day) <= Date.now()),
})

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    return { id: await addTestimonial(usePrisma(), input) }
  })
})
