import { getEnv } from '../utils/env'
import { buildRobots } from '../utils/robots'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8')
  return buildRobots(getEnv().APP_URL, __PUBLISHABLE__)
})
