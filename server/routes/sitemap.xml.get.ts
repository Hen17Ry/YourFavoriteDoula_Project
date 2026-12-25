import { getEnv } from '../utils/env'
import { buildSitemap } from '../utils/robots'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  return buildSitemap(getEnv().APP_URL)
})
