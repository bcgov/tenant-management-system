import { Request, Response, NextFunction } from 'express'
import logger from './logger'
import { sendErrorResponse } from './error.handler'
import { config } from '../services/config.service'
import { getSecurityCaller } from './request-caller'
import { countRefusedRequest } from './metrics'

const OPERATIONS_ADMIN_ROLE = 'TMS.OPERATIONS_ADMIN'

const isTmsToken = (req: Request) =>
  Boolean(config.oidc.tmsAudience) &&
  req.decodedJwt?.aud === config.oidc.tmsAudience

export const hasOperationsAdminRole = (req: Request) =>
  isTmsToken(req) &&
  (req.decodedJwt?.client_roles || []).includes(OPERATIONS_ADMIN_ROLE)

export const checkOperationsAdmin = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (!hasOperationsAdminRole(req)) {
    logger.warn(
      'Access denied: User does not have required role: TMS.OPERATIONS_ADMIN',
      {
        roles: req.decodedJwt?.client_roles || [],
        isTmsToken: isTmsToken(req),
        route: req.route?.path,
        ...getSecurityCaller(req),
      },
    )
    countRefusedRequest('operations_admin_required')

    sendErrorResponse(
      res,
      'Authorization Failure',
      'Access denied: User does not have required role',
      403,
      'Forbidden',
    )

    return
  }

  next()
}
