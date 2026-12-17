import { Request } from 'express'
import cors, { CorsOptions } from 'cors'
import logger from './logger'
import { getSecurityCaller } from './request-caller'

type OriginCallback = (error: Error | null, allow?: boolean) => void

const isAllowedOrigin = (allowedOrigins: string[], origin?: string) =>
  !origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)

const optionsForRequest = (
  req: Request,
  allowedOrigins: string[],
): CorsOptions => ({
  origin: (origin: string | undefined, callback: OriginCallback) => {
    if (isAllowedOrigin(allowedOrigins, origin)) {
      return callback(null, true)
    }
    const msg = `CORS Error: This site ${origin} does not have access`
    logger.warn(msg, { origin, ...getSecurityCaller(req) })
    return callback(new Error(msg), false)
  },
})

export const checkCors = (allowedOrigins: string[]) =>
  cors<Request>((req, setOptions) =>
    setOptions(null, optionsForRequest(req, allowedOrigins)),
  )
