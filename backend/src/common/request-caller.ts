import { Request } from 'express'
import { RoutesConstants } from './routes.constants'

const MAX_LOGGED_PATH_LENGTH = 200
const MAX_LOGGED_USER_AGENT_LENGTH = 100
const HEALTH_PATHS = [
  RoutesConstants.HEALTH,
  '/health',
  `/api${RoutesConstants.HEALTH}`,
]

const asText = (value: unknown) =>
  typeof value === 'string' && value ? value : undefined

export const getRequestCaller = (req: Request) => ({
  userId: req.decodedJwt?.idir_user_guid || req.decodedJwt?.bceid_user_guid,
  audience: asText(req.decodedJwt?.aud),
  azp: asText(req.decodedJwt?.azp),
  clientIp: req.ip,
})

export const getSecurityCaller = (req: Request) => ({
  ...getRequestCaller(req),
  userAgent: asText(req.headers?.['user-agent'])?.slice(
    0,
    MAX_LOGGED_USER_AGENT_LENGTH,
  ),
})

export const getRequestPath = (req: Request) =>
  (req.originalUrl || req.url || '')
    .split('?')[0]
    .slice(0, MAX_LOGGED_PATH_LENGTH)

export const isHealthCheck = (req: Request) => {
  const path = getRequestPath(req)
  return HEALTH_PATHS.some(
    (healthPath) => path === healthPath || path.startsWith(`${healthPath}/`),
  )
}
