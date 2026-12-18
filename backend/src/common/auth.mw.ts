import { Request, Response, NextFunction } from 'express'
import { expressjwt as jwt } from 'express-jwt'
import jwksRsa from 'jwks-rsa'
import logger from './logger'
import { UnauthorizedError } from '../errors/UnauthorizedError'
import { RoutesConstants } from './routes.constants'
import { TMSConstants } from './tms.constants'
import { config } from '../services/config.service'
import { sendErrorResponse } from './error.handler'
import { sharedServiceRepository } from '../repositories/shared-service.repository'
import { SharedService } from '../entities/SharedService'
import { getSecurityCaller } from './request-caller'
import { countRefusedRequest } from './metrics'

const sendUnauthorized = (res: Response, message: string) => {
  return sendErrorResponse(res, 'Unauthorized', message, 401, 'Unauthorized')
}

const sendForbidden = (res: Response, message: string) => {
  return sendErrorResponse(
    res,
    'Authorization Failure',
    message,
    403,
    'Forbidden',
  )
}

interface CheckJwtOptions {
  sharedServiceAccess?: boolean
  headlessAccess?: boolean
  serviceAccountAccess?: boolean
  serviceAccountOnly?: boolean
  skipSsoUserParamMatch?: boolean
}

interface JwtValidationError extends Error {
  code?: string
  inner?: {
    message?: string
  }
}

const getAuthenticationFailureReason = (error: JwtValidationError): string => {
  const message = `${error.message} ${error.inner?.message || ''}`.toLowerCase()

  if (message.includes('missing') || message.includes('bearer')) {
    return 'missing_token'
  }
  if (message.includes('expired')) {
    return 'token_expired'
  }
  if (message.includes('audience')) {
    return 'invalid_audience'
  }
  if (message.includes('issuer')) {
    return 'invalid_issuer'
  }
  if (message.includes('signature')) {
    return 'invalid_signature'
  }

  return 'invalid_token'
}

const logRefusal = (
  req: Request,
  message: string,
  meta: { reason: string } & Record<string, unknown>,
) => {
  logger.warn(message, { ...meta, ...getSecurityCaller(req) })
  countRefusedRequest(meta.reason)
}

const logJwtValidationError = (
  req: Request,
  message: string,
  error: JwtValidationError,
) => {
  logRefusal(req, message, {
    reason: getAuthenticationFailureReason(error),
    code: error.code,
    error: error.inner?.message || error.message,
  })
}

const getProvider = (decodedJwt?: Express.DecodedJwt) =>
  decodedJwt?.idp || decodedJwt?.identity_provider

const isIdirProvider = (provider: unknown) =>
  provider === TMSConstants.IDIR_PROVIDER ||
  provider === TMSConstants.AZURE_IDIR_PROVIDER

const allowTmsIdirUser = (req: Request, res: Response): boolean => {
  const provider = getProvider(req.decodedJwt)

  if (!isIdirProvider(provider)) {
    logRefusal(req, 'Invalid provider - TMS endpoints require IDIR access', {
      reason: 'unsupported_identity_provider',
      provider,
      expectedProvider: [
        TMSConstants.IDIR_PROVIDER,
        TMSConstants.AZURE_IDIR_PROVIDER,
      ],
    })
    sendUnauthorized(res, 'TMS endpoints require IDIR or Azure IDIR access')
    return false
  }

  req.idpType = 'idir'
  return true
}

const getAudience = (decodedJwt?: Express.DecodedJwt) =>
  typeof decodedJwt?.aud === 'string' ? decodedJwt.aud : undefined

const isTmsAudience = (audience?: string) =>
  Boolean(audience) && audience === config.oidc.tmsAudience

const findServiceForAudience = async (audience?: string) =>
  audience
    ? sharedServiceRepository.findSharedServiceByClientIdentifier(audience)
    : null

const runOrPassError = async (
  next: NextFunction,
  action: () => Promise<unknown>,
) => {
  try {
    await action()
  } catch (error: unknown) {
    next(error)
  }
}

const refuseUnregisteredApp = (req: Request, res: Response) => {
  logRefusal(req, 'JWT validation failed', {
    reason: 'invalid_audience',
    code: 'invalid_token',
    error: 'jwt audience invalid',
  })
  return sendUnauthorized(res, 'Error occurred during authentication')
}

const refuseNonTmsToken = async (req: Request, res: Response) => {
  const audience = getAudience(req.decodedJwt)
  const sharedService = await findServiceForAudience(audience)

  if (!sharedService) {
    return refuseUnregisteredApp(req, res)
  }

  const canUseHeadless =
    sharedService.isActive && sharedService.allowHeadlessOps
  logRefusal(req, 'Connected service called a route it cannot use', {
    reason: canUseHeadless ? 'web_app_only' : 'headless_not_allowed',
    audience,
  })
  return sendForbidden(
    res,
    canUseHeadless
      ? TMSConstants.HEADLESS_WEB_APP_ONLY
      : TMSConstants.HEADLESS_SERVICE_NOT_ALLOWED,
  )
}

const toHeadlessService = (
  sharedService: SharedService,
): Express.HeadlessService => ({
  id: sharedService.id,
  name: sharedService.name,
  displayName: sharedService.displayName,
  clientIdentifier: sharedService.clientIdentifier,
})

const resolveHeadlessAccess = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const audience = getAudience(req.decodedJwt)

  if (isTmsAudience(audience)) {
    if (allowTmsIdirUser(req, res)) {
      next()
    }
    return
  }

  const sharedService = await findServiceForAudience(audience)

  if (!sharedService) {
    return refuseUnregisteredApp(req, res)
  }

  if (!sharedService.isActive || !sharedService.allowHeadlessOps) {
    logRefusal(req, 'Connected service is not allowed headless access', {
      reason: 'headless_not_allowed',
      audience,
    })
    return sendForbidden(res, TMSConstants.HEADLESS_SERVICE_NOT_ALLOWED)
  }

  const provider = getProvider(req.decodedJwt)
  if (!isIdirProvider(provider)) {
    logRefusal(req, 'Headless access requires an IDIR user', {
      reason: 'unsupported_identity_provider',
      provider,
    })
    return sendForbidden(res, TMSConstants.HEADLESS_IDIR_ONLY)
  }

  req.isHeadlessAccess = true
  req.headlessService = toHeadlessService(sharedService)
  req.idpType = 'idir'
  next()
}

const createJwtMiddleware = () => {
  return jwt({
    secret: jwksRsa.expressJwtSecret({
      cache: true,
      jwksUri: config.oidc.jwksUri,
      handleSigningKeyError: (err, cb) => {
        logger.error('JWT signing key lookup failed', {
          reason: 'jwks_error',
          error: err?.message,
          stack: err?.stack,
        })
        cb(new UnauthorizedError('Error occurred during authentication'))
      },
    }),
    issuer: config.oidc.issuer,
    algorithms: ['RS256'],
    requestProperty: 'decodedJwt',
    getToken: function fromHeaderOrQuerystring(req) {
      const authHeader = req.headers.authorization
      const [scheme, token] = authHeader?.split(' ') || []
      if (scheme === 'Bearer' && token) {
        return token
      }
      throw new UnauthorizedError('Bearer token is missing or invalid')
    },
  }).unless({ path: [RoutesConstants.HEALTH, RoutesConstants.JWKS] })
}

const tokenUserMatchesUrl = (req: Request) => {
  const tokenUserId: string | undefined =
    req.decodedJwt?.idir_user_guid || req.decodedJwt?.bceid_user_guid
  return tokenUserId === req.params.ssoUserId
}

const refuseUserMismatch = (req: Request, res: Response) => {
  logRefusal(req, 'JWT user does not match requested user', {
    reason: 'user_mismatch',
    route: req.route?.path,
  })

  return res.status(403).json({
    error: 'Forbidden',
    message: 'Access denied - the requested user does not match the token user',
    statusCode: 403,
  })
}

const allowBceidBothUser = (
  req: Request,
  res: Response,
  provider: string,
): boolean => {
  if (req.decodedJwt?.bceid_business_guid) {
    req.idpType = 'bceidbusiness'
    logger.debug('Identity provider resolved', { provider: 'bceidbusiness' })
    return true
  }

  logRefusal(req, 'Unsupported identity provider', {
    reason: 'unsupported_identity_provider',
    provider,
  })
  sendUnauthorized(res, 'Unsupported identity provider')
  return false
}

const allowSharedServiceUser = (req: Request, res: Response): boolean => {
  req.isSharedServiceAccess = true
  const provider = getProvider(req.decodedJwt)

  if (!provider) {
    return true
  }
  if (provider === TMSConstants.BCEID_BOTH_PROVIDER) {
    return allowBceidBothUser(req, res, provider)
  }
  if (provider === TMSConstants.BUSINESS_BCEID_PROVIDER) {
    req.idpType = 'bceidbusiness'
    return true
  }
  if (isIdirProvider(provider)) {
    req.idpType = 'idir'
    return true
  }

  logRefusal(req, 'Invalid provider for shared service access', {
    reason: 'unsupported_identity_provider',
    provider,
  })
  sendUnauthorized(res, 'Unsupported identity provider')
  return false
}

const isNonTmsTokenOnWebAppRoute = (req: Request, options: CheckJwtOptions) =>
  !options.sharedServiceAccess &&
  !options.headlessAccess &&
  Boolean(req.decodedJwt) &&
  !isTmsAudience(getAudience(req.decodedJwt))

const isOtherUserInUrl = (req: Request, options: CheckJwtOptions) =>
  Boolean(req.params.ssoUserId) &&
  !options.skipSsoUserParamMatch &&
  !tokenUserMatchesUrl(req)

const getAzp = (decodedJwt?: Express.DecodedJwt) =>
  typeof decodedJwt?.azp === 'string' && decodedJwt.azp
    ? decodedJwt.azp
    : undefined

const isServiceAccountToken = (decodedJwt?: Express.DecodedJwt) =>
  Boolean(decodedJwt) &&
  !getProvider(decodedJwt) &&
  !decodedJwt?.idir_user_guid &&
  !decodedJwt?.bceid_user_guid

const findServiceForAzp = async (clientIdentifier?: string) =>
  clientIdentifier
    ? sharedServiceRepository.findSharedServiceByServiceAccountClientIdentifier(
        clientIdentifier,
      )
    : null

const isServiceAccountAudience = (
  decodedJwt: Express.DecodedJwt | undefined,
  clientIdentifier: string | undefined,
) => {
  const audience = getAudience(decodedJwt)
  return (
    Boolean(audience) &&
    (audience === clientIdentifier || isTmsAudience(audience))
  )
}

const canUseServiceAccount = (sharedService: SharedService) =>
  sharedService.isActive &&
  sharedService.allowHeadlessOps &&
  sharedService.allowServiceAccounts

const refuseServiceAccount = (
  req: Request,
  res: Response,
  logMessage: string,
  reason: string,
  clientIdentifier: string | undefined,
  message: string,
) => {
  logRefusal(req, logMessage, { reason, clientIdentifier })
  return sendForbidden(res, message)
}

const resolveServiceAccountAccess = (
  req: Request,
  res: Response,
  next: NextFunction,
  sharedService: SharedService,
) => {
  const clientIdentifier = getAzp(req.decodedJwt)

  if (!isServiceAccountAudience(req.decodedJwt, clientIdentifier)) {
    logRefusal(req, 'Service account token has the wrong audience', {
      reason: 'invalid_audience',
      clientIdentifier,
    })
    return sendUnauthorized(res, 'Error occurred during authentication')
  }

  if (!canUseServiceAccount(sharedService)) {
    return refuseServiceAccount(
      req,
      res,
      'Connected service is not allowed service account access',
      'service_account_not_allowed',
      clientIdentifier,
      TMSConstants.SERVICE_ACCOUNT_NOT_ALLOWED,
    )
  }

  if (req.method !== 'GET') {
    return refuseServiceAccount(
      req,
      res,
      'Service account access is read only',
      'service_account_read_only',
      clientIdentifier,
      TMSConstants.SERVICE_ACCOUNT_READ_ONLY,
    )
  }

  req.isServiceAccountAccess = true
  req.headlessService = toHeadlessService(sharedService)
  next()
}

const handleUserToken = (
  req: Request,
  res: Response,
  next: NextFunction,
  options: CheckJwtOptions,
) => {
  if (options.serviceAccountOnly) {
    logRefusal(req, 'User token called a service account only route', {
      reason: 'service_account_only',
      route: req.route?.path,
    })
    sendForbidden(res, TMSConstants.SERVICE_ACCOUNT_ONLY)
    return
  }

  if (isNonTmsTokenOnWebAppRoute(req, options)) {
    void runOrPassError(next, () => refuseNonTmsToken(req, res))
    return
  }

  if (isOtherUserInUrl(req, options)) {
    refuseUserMismatch(req, res)
    return
  }

  if (options.headlessAccess) {
    void runOrPassError(next, () => resolveHeadlessAccess(req, res, next))
    return
  }

  const allowed = options.sharedServiceAccess
    ? allowSharedServiceUser(req, res)
    : !req.decodedJwt || allowTmsIdirUser(req, res)

  if (allowed) {
    next()
  }
}

const handleServiceAccountToken = async (
  req: Request,
  res: Response,
  next: NextFunction,
  options: CheckJwtOptions,
) => {
  const clientIdentifier = getAzp(req.decodedJwt)
  const sharedService = await findServiceForAzp(clientIdentifier)

  if (!sharedService) {
    handleUserToken(req, res, next, options)
    return
  }

  if (!options.serviceAccountAccess) {
    return refuseServiceAccount(
      req,
      res,
      'Service account called a route it cannot use',
      'service_account_route_not_allowed',
      clientIdentifier,
      TMSConstants.SERVICE_ACCOUNT_ROUTE_NOT_ALLOWED,
    )
  }

  return resolveServiceAccountAccess(req, res, next, sharedService)
}

const handleVerifiedToken = (
  req: Request,
  res: Response,
  next: NextFunction,
  options: CheckJwtOptions,
) => {
  if (isServiceAccountToken(req.decodedJwt)) {
    void runOrPassError(next, () =>
      handleServiceAccountToken(req, res, next, options),
    )
    return
  }

  handleUserToken(req, res, next, options)
}

export const checkJwt = (options: CheckJwtOptions = {}) => {
  const middleware = createJwtMiddleware()

  return (req: Request, res: Response, next: NextFunction) => {
    void middleware(req, res, (err) => {
      if (err) {
        logJwtValidationError(
          req,
          'JWT validation failed',
          err as JwtValidationError,
        )
        sendUnauthorized(res, 'Error occurred during authentication')
        return
      }

      try {
        handleVerifiedToken(req, res, next, options)
      } catch (error: unknown) {
        next(error)
      }
    })
  }
}

export const extractOidcSub = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (req.decodedJwt) {
    logger.debug('Authenticated request', {
      provider: req.decodedJwt.idp || req.decodedJwt.identity_provider,
    })
    next()
  } else {
    logger.error('No decodedJwt found in request')
    sendUnauthorized(res, 'Error occurred during authentication')
  }
}

export const jwtErrorHandler = (
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (err instanceof Error && err.name === 'UnauthorizedError') {
    logJwtValidationError(
      req,
      'JWT validation failed',
      err as JwtValidationError,
    )

    return sendUnauthorized(res, 'Error occurred during authentication')
  }
  next(err)
}
