import type { AddressInfo } from 'node:net'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import type { Duplex } from 'node:stream'
import { test as base } from '@playwright/test'
import { newIp } from './client'

export { expect } from '@playwright/test'

/**
 * Donne une adresse IP à un navigateur : ses connexions passent par ce tunnel, qui sort de 127.x.y.z.
 * Le tunnel ne lit rien, le HTTPS va du navigateur à Caddy. C'est donc Caddy qui constate l'adresse, comme en production.
 */
export async function startTunnel(ip = newIp()) {
  const open = new Set<Duplex>()
  let isCut = false
  const server = createServer((_, response) => response.writeHead(502).end())
  server.on('connect', (request, client, head) => {
    if (isCut) return void client.destroy()
    const caddy = connect({ host: '127.0.0.1', port: Number(request.url!.split(':').at(-1)), localAddress: ip }, () => {
      client.write('HTTP/1.1 200 OK\r\n\r\n')
      caddy.write(head)
      caddy.pipe(client).pipe(caddy)
    })
    open.add(client)
    caddy.on('error', () => client.destroy()).on('close', () => client.destroy())
    client.on('error', () => caddy.destroy()).on('close', () => (open.delete(client), caddy.destroy()))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  return {
    proxy: { server: `http://127.0.0.1:${(server.address() as AddressInfo).port}` },
    /** Comme un tunnel de métro : plus rien ne passe, puis tout revient. */
    cut: () => {
      isCut = true
      for (const client of open) client.destroy()
    },
    restore: () => {
      isCut = false
    },
    stop: () => {
      server.close()
      server.closeAllConnections()
      // Les tunnels déjà ouverts ne comptent pas parmi les connexions du serveur
      for (const client of open) client.destroy()
    },
  }
}

/** Une adresse IP par test : les limites de l'un ne gênent pas l'autre. */
export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  proxy: async ({}, use) => {
    const tunnel = await startTunnel()
    await use(tunnel.proxy)
    tunnel.stop()
  },
})
