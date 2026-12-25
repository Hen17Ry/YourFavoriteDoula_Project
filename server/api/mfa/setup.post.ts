import { renderSVG } from 'uqr'
import { orUnavailable, requireStage } from '../../utils/auth'
import { useRedis } from '../../utils/redis'
import { getSetupSecret, getSetupUri } from '../../utils/two-factor'

/** Secret à enregistrer dans l'application. Le QR code est dessiné ici, sans service extérieur. */
export default defineEventHandler(async (event) => {
  const { token, userId, email } = await requireStage(event, 'setup')
  const secret = await orUnavailable(() => getSetupSecret(useRedis(), token, userId))
  const uri = getSetupUri(secret, email)
  const svg = renderSVG(uri, { border: 2, whiteColor: '#ffffff', blackColor: '#3a2e4a' })
  return { secret, uri, qrCode: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` }
})
