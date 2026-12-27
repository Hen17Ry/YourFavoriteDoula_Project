import { orUnavailable, requireRole } from '../../../utils/auth'
import { usePrisma } from '../../../utils/prisma'
import { listTestimonials } from '../../../utils/testimonials'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(() => listTestimonials(usePrisma()))
})
