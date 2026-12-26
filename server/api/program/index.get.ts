import { orUnavailable, requireUser } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { readProgram } from '../../utils/program'
import { programOptions } from '../../utils/program-input'

/** Les six modules, et où en est la personne qui demande. Personne ne peut demander ceux d'une autre. */
export default defineEventHandler(async (event) => {
  const auth = await requireUser(event)
  return orUnavailable(() => readProgram(usePrisma(), auth, programOptions()))
})
