import { randomUUID } from 'node:crypto'
import Stripe from 'stripe'
import { createStripe } from '../server/utils/payments/stripe'

type Row = Record<string, unknown> & { id: string }
/** Ce que fait la banque quand un prélèvement part sans la mère. */
export type Bank = 'ok' | 'card_declined' | 'expired_card' | 'authentication_required'
/** Fausses clés, écrites en morceaux : aucune n'a jamais existé chez Stripe. */
export const FAKE_KEY = ['sk', 'test', 'fausse000000'].join('_')
export const FAKE_SECRET = ['whsec', 'fausse000000'].join('_')

/**
 * Un Stripe en mémoire : le vrai SDK et le vrai `stripe.ts` lui parlent, sans Internet. Il ne sait faire que ce que le site demande, et
 * refuse le reste. Le vrai comportement se vérifie avec « pnpm stripe:test ».
 */
export function createFakeStripe() {
  const tables: Record<string, Map<string, Row>> = {}
  const table = (name: string) => tables[name] ??= new Map()
  const calls: { method: string, path: string, body: Record<string, string>, key: string | null }[] = []
  const answers = new Map<string, { print: string, status: number, body: unknown }>()
  const state = { bank: 'ok' as Bank, refund: 'succeeded', forgetKeys: false, isDown: false, cutAfterCharge: false }
  const add = (name: string, prefix: string, row: Record<string, unknown>) => {
    const made = { ...row, id: `${prefix}_${randomUUID().replaceAll('-', '')}`, livemode: false } as Row
    table(name).set(made.id, made)
    return made
  }
  const metadataOf = (body: Record<string, string>, prefix = 'metadata') => Object.fromEntries(Object.entries(body).filter(([key]) => key.startsWith(`${prefix}[`)).map(([key, value]) => [key.slice(prefix.length + 1, -1), value]))
  const missing = { status: 404, body: { error: { type: 'invalid_request_error', code: 'resource_missing', message: 'absent' } } }
  const list = (rows: Row[]) => ({ status: 200, body: { object: 'list', data: rows.reverse(), has_more: false } })

  function answer(method: string, path: string, body: Record<string, string>, query: URLSearchParams): { status: number, body: unknown } {
    const [name = '', id = '', action = ''] = path.replace('/v1/', '').replace('checkout/sessions', 'sessions').split('/')
    const row = id ? table(name).get(id) : undefined
    if (id && !row) return missing
    if (name === 'sessions' && method === 'POST') {
      const session = add('sessions', 'cs_test', {
        mode: body.mode, status: 'open', payment_status: 'unpaid', client_reference_id: body.client_reference_id, amount_total: Number(body['line_items[0][price_data][unit_amount]'] ?? 0),
        currency: body['line_items[0][price_data][currency]'] ?? body.currency, customer: body.customer ?? null, payment_intent: null, setup_intent: null, asked: body,
      })
      session.url = `https://checkout.stripe.com/c/pay/${session.id}`
      return { status: 200, body: session }
    }
    if (name === 'payment_intents' && !id && method === 'GET') return table('customers').has(query.get('customer')!) ? list([...table(name).values()].filter(({ customer }) => customer === query.get('customer'))) : missing
    if (name === 'payment_intents' && !id) {
      if (!table('payment_methods').get(body.payment_method!)?.customer) return missing
      const error = state.bank === 'ok' ? null : { type: 'card_error', code: state.bank, decline_code: state.bank === 'expired_card' ? null : state.bank }
      const intent = add(name, 'pi', { amount: Number(body.amount), currency: body.currency, customer: body.customer, payment_method: body.payment_method, status: error ? 'requires_payment_method' : 'succeeded', metadata: metadataOf(body), last_payment_error: error })
      return error ? { status: 402, body: { error: { ...error, message: 'refus', payment_intent: intent } } } : { status: 200, body: intent }
    }
    if (name === 'payment_intents' && action === 'cancel') row!.status = 'canceled'
    if (name === 'payment_methods' && action === 'detach') row!.customer = null
    if (name === 'customers' && action === 'payment_methods') return list([...table('payment_methods').values()].filter(({ customer }) => customer === id))
    if (name === 'customers' && method === 'DELETE') {
      table(name).delete(id)
      return { status: 200, body: { id, deleted: true } }
    }
    if (name === 'refunds' && !id && method === 'GET') return list([...table(name).values()].filter(refund => refund.payment_intent === query.get('payment_intent')))
    if (name === 'refunds' && !id) return { status: 200, body: add(name, 're', { amount: Number(body.amount), payment_intent: body.payment_intent, status: state.refund, metadata: metadataOf(body) }) }
    if (name === 'events' && !id) return list([...table(name).values()])
    return row ? { status: 200, body: row } : { status: 400, body: { error: { type: 'invalid_request_error', message: `imprévu : ${method} ${path}` } } }
  }

  const fetchFake = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input)), method = init.method ?? 'GET', headers = new Headers(init.headers), key = headers.get('idempotency-key')
    const body = Object.fromEntries(new URLSearchParams(String(init.body ?? '')))
    calls.push({ method, path: url.pathname, body, key })
    if (state.isDown) throw new TypeError('réseau coupé')
    const print = `${method} ${url.pathname} ${JSON.stringify(body)}`, old = key && !state.forgetKeys ? answers.get(key) : undefined
    let result: { status: number, body: unknown }
    if (old) result = old.print === print ? old : { status: 400, body: { error: { type: 'idempotency_error', message: 'autre demande' } } }
    else {
      result = structuredClone(answer(method, url.pathname, body, url.searchParams))
      // Comme Stripe : une demande refusée avant d'être exécutée ne garde pas sa clé
      if (key && method === 'POST' && ![400, 404].includes(result.status)) answers.set(key, { print, ...result })
    }
    if (state.cutAfterCharge && url.pathname === '/v1/payment_intents' && method === 'POST') throw new TypeError('réponse perdue')
    return new Response(JSON.stringify(result.body), { status: result.status, headers: { 'content-type': 'application/json', 'request-id': 'req_test', 'stripe-should-retry': 'false' } })
  }
  const provider = createStripe({ secretKey: FAKE_KEY, webhookSecret: FAKE_SECRET, isLive: false, httpClient: Stripe.createFetchHttpClient(fetchFake as typeof fetch) })

  return {
    provider, calls, state, table, add,
    /** La mère paie, ou donne sa carte, sur la page de Stripe. */
    complete(id: string) {
      const session = table('sessions').get(id)!, asked = session.asked as Record<string, string>
      const keeps = session.mode === 'setup' || asked['payment_intent_data[setup_future_usage]'] === 'off_session'
      const customer = keeps ? (session.customer as string | null) ?? add('customers', 'cus', { email: asked.customer_email }).id : null
      const card = add('payment_methods', 'pm', { customer }).id
      if (session.mode === 'setup') session.setup_intent = add('setup_intents', 'seti', { status: 'succeeded', payment_method: card })
      else session.payment_intent = add('payment_intents', 'pi', { amount: session.amount_total, currency: session.currency, customer, payment_method: card, status: 'succeeded', setup_future_usage: keeps ? 'off_session' : null, metadata: metadataOf(asked, 'payment_intent_data[metadata]'), last_payment_error: null })
      Object.assign(session, { status: 'complete', payment_status: session.mode === 'setup' ? 'no_payment_required' : 'paid', customer })
      return { card, customer, intent: (session.payment_intent as Row | null)?.id ?? null }
    },
    dispute: (intent: string, status = 'needs_response', due = new Date(Date.now() + 7 * 86_400_000), amount = 14900) =>
      add('disputes', 'du', { payment_intent: intent, status, amount, currency: 'eur', evidence_details: { due_by: Math.floor(due.getTime() / 1000) } }),
  }
}

/** Une notification signée comme par Stripe. */
export function signEvent(type: string, object: object, { secret = FAKE_SECRET, at = new Date(), livemode = false, id = `evt_${randomUUID()}` } = {}) {
  const body = JSON.stringify({ id, object: 'event', type, livemode, api_version: '2026-12-16.endive', created: Math.floor(at.getTime() / 1000), data: { object } })
  const signature = new Stripe(FAKE_KEY).webhooks.generateTestHeaderString({ payload: body, secret, timestamp: Math.floor(at.getTime() / 1000) })
  return { id, body, signature }
}
