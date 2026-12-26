import { z } from 'zod'
import { cleanMessage, MESSAGE_MAX, TEMPLATE_TITLE_MAX } from '../../shared/utils/messages'

/** Nettoyé avant d'être mesuré, puis chiffré. Affiché ensuite comme du texte, jamais comme du HTML. */
export const messageSchema = z.string().max(MESSAGE_MAX * 2).transform(cleanMessage).pipe(z.string().min(1).max(MESSAGE_MAX))
export const templateSchema = { title: z.string().trim().min(1).max(TEMPLATE_TITLE_MAX).regex(/^[^\p{C}<>]*$/u), body: messageSchema }
