import { orUnavailable, requireRole } from '../../utils/auth'
import { listReviews } from '../../utils/contents/review'
import { getContentName } from '../../utils/contents/names'
import { usePrisma } from '../../utils/prisma'

/** Les textes de son domaine, et rien d'autre : ni cliente, ni appel, ni vente. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'REVIEWER')
  return orUnavailable(async () => {
    const { reviewer, ...lists } = await listReviews(usePrisma(), userId)
    const name = (lines: typeof lists.todo) => lines.map(({ key, title, ...line }) => ({ ...line, name: getContentName({ kind: line.kind, key }, title) }))
    return { reviewer, todo: name(lists.todo), old: name(lists.old), done: name(lists.done) }
  })
})
