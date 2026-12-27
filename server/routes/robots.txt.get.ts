import { getEnv } from '../utils/env'
import { isPublishable } from '../utils/publishable'
import { buildRobots } from '../utils/robots'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8')
  return buildRobots(getEnv().APP_URL, isPublishable())
})
