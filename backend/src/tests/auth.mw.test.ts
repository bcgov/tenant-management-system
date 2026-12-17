import request from 'supertest'
import express from 'express'
import { checkJwt, extractOidcSub, jwtErrorHandler } from '../common/auth.mw'
import logger from '../common/logger'
import * as metrics from '../common/metrics'
import { UnauthorizedError } from '../errors/UnauthorizedError'
import { config } from '../services/config.service'
import { sharedServiceRepository } from '../repositories/shared-service.repository'

type JwtMiddleware = (
  req: express.Request,
  res: express.Response,
  next: (err?: unknown) => void,
) => void

let mockJwtOptions: Record<string, unknown>
let mockJwksOptions: Record<string, unknown>
let mockJwtBehaviour: JwtMiddleware

jest.mock('express-jwt', () => ({
  expressjwt: jest.fn((options: Record<string, unknown>) => {
    mockJwtOptions = options
    const middleware = ((req, res, next) =>
      mockJwtBehaviour(req, res, next)) as JwtMiddleware & { unless: jest.Mock }
    middleware.unless = jest.fn(() => middleware)
    return middleware
  }),
}))

jest.mock('jwks-rsa', () => ({
  expressJwtSecret: jest.fn((options: Record<string, unknown>) => {
    mockJwksOptions = options
    return 'mock-secret'
  }),
}))

jest.mock('../common/logger', () => ({
  __esModule: true,
  default: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}))

jest.mock('../repositories/shared-service.repository', () => ({
  sharedServiceRepository: {
    findSharedServiceByClientIdentifier: jest.fn(),
    findSharedServiceByServiceAccountClientIdentifier: jest.fn(),
  },
}))

const mockLoggerWarn = logger.warn as jest.Mock
const mockFindSharedService =
  sharedServiceRepository.findSharedServiceByClientIdentifier as jest.Mock
const mockFindServiceAccountService =
  sharedServiceRepository.findSharedServiceByServiceAccountClientIdentifier as jest.Mock

const MY_USER_ID = 'F45AFBBD68C51D6F956BA3A1DE1878A2'

function signedInAs(decodedJwt: Record<string, unknown>) {
  mockJwtBehaviour = (req, _res, next) => {
    req.decodedJwt = { aud: config.oidc.tmsAudience, ...decodedJwt }
    next()
  }
}

function signInFailsWith(error: Error) {
  mockJwtBehaviour = (_req, _res, next) => next(error)
}

function createApp(
  path: string,
  options?: Parameters<typeof checkJwt>[0],
): express.Application {
  const app = express()
  app.all(path, checkJwt(options), (req, res) => {
    res.status(200).send({
      idpType: req.idpType,
      isHeadlessAccess: req.isHeadlessAccess,
      isServiceAccountAccess: req.isServiceAccountAccess,
      headlessService: req.headlessService,
    })
  })
  app.use(
    (
      _err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.status(500).send({ error: 'server error' })
    },
  )
  return app
}

beforeEach(() => {
  jest.clearAllMocks()
  signedInAs({ idir_user_guid: MY_USER_ID, idp: 'idir' })
})

describe('when the token is not valid', () => {
  it('sends back a 401 with a plain error message', async () => {
    signInFailsWith(new Error('jwt malformed'))

    const response = await request(createApp('/tenants')).get('/tenants')

    expect(response.status).toBe(401)
    expect(response.body).toEqual({
      name: 'Unauthorized',
      message: 'Error occurred during authentication',
      httpResponseCode: 401,
      errorMessage: 'Unauthorized',
    })
  })

  it.each([
    ['No authorization token was found', 'invalid_token'],
    ['Bearer token is missing or invalid', 'missing_token'],
    ['jwt expired', 'token_expired'],
    ['jwt audience invalid', 'invalid_audience'],
    ['jwt issuer invalid', 'invalid_issuer'],
    ['invalid signature', 'invalid_signature'],
    ['something else went wrong', 'invalid_token'],
  ])('logs "%s" as %s', async (message, expectedReason) => {
    signInFailsWith(new Error(message))

    await request(createApp('/tenants')).get('/tenants')

    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'JWT validation failed',
      expect.objectContaining({ reason: expectedReason }),
    )
  })

  it('uses the more detailed inner message when there is one', async () => {
    const error = Object.assign(new Error('outer'), {
      inner: { message: 'jwt expired' },
    })
    signInFailsWith(error)

    await request(createApp('/tenants')).get('/tenants')

    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'JWT validation failed',
      expect.objectContaining({
        reason: 'token_expired',
        error: 'jwt expired',
      }),
    )
  })
})

describe('when the URL names a user', () => {
  it('lets you through when the URL is about you', async () => {
    const response = await request(createApp('/users/:ssoUserId')).get(
      `/users/${MY_USER_ID}`,
    )

    expect(response.status).toBe(200)
  })

  it('works the same for a BCeID sign in', async () => {
    signedInAs({ bceid_user_guid: MY_USER_ID, idp: 'idir' })

    const response = await request(createApp('/users/:ssoUserId')).get(
      `/users/${MY_USER_ID}`,
    )

    expect(response.status).toBe(200)
  })

  it('blocks you from looking at someone else', async () => {
    const response = await request(createApp('/users/:ssoUserId')).get(
      '/users/SOMEONEELSE',
    )

    expect(response.status).toBe(403)
    expect(response.body).toMatchObject({
      error: 'Forbidden',
      message:
        'Access denied - the requested user does not match the token user',
      statusCode: 403,
    })
  })

  it('counts the refusal by its reason', async () => {
    const countRefusedRequest = jest.spyOn(metrics, 'countRefusedRequest')

    await request(createApp('/users/:ssoUserId')).get('/users/SOMEONEELSE')

    expect(countRefusedRequest).toHaveBeenCalledWith('user_mismatch')
    countRefusedRequest.mockRestore()
  })

  it('lets an admin route skip that check', async () => {
    const app = createApp('/users/:ssoUserId', { skipSsoUserParamMatch: true })

    const response = await request(app).get('/users/SOMEONEELSE')

    expect(response.status).toBe(200)
  })
})

describe('signing in to CSTAR', () => {
  it.each(['idir', 'azureidir'])('lets %s users in', async (provider) => {
    signedInAs({ idir_user_guid: MY_USER_ID, idp: provider })

    const response = await request(createApp('/tenants')).get('/tenants')

    expect(response.status).toBe(200)
    expect(response.body.idpType).toBe('idir')
  })

  it('turns away anyone who is not an IDIR user', async () => {
    signedInAs({ idir_user_guid: MY_USER_ID, idp: 'bceidbusiness' })

    const response = await request(createApp('/tenants')).get('/tenants')

    expect(response.status).toBe(401)
    expect(response.body.message).toBe(
      'TMS endpoints require IDIR or Azure IDIR access',
    )
  })

  it('still works when the token names the provider differently', async () => {
    signedInAs({ idir_user_guid: MY_USER_ID, identity_provider: 'idir' })

    const response = await request(createApp('/tenants')).get('/tenants')

    expect(response.status).toBe(200)
  })

  it('passes an unexpected error on as a server error', async () => {
    mockJwtBehaviour = (req, _res, next) => {
      req.decodedJwt = {
        get aud(): string {
          throw new Error('token could not be read')
        },
      } as Express.DecodedJwt
      next()
    }

    const response = await request(createApp('/tenants')).get('/tenants')

    expect(response.status).toBe(500)
  })
})

describe('when another service calls us', () => {
  const sharedService = { sharedServiceAccess: true }

  it('accepts a business BCeID sign in', async () => {
    signedInAs({ idp: 'bceidbusiness' })

    const response = await request(createApp('/tenants', sharedService)).get(
      '/tenants',
    )

    expect(response.status).toBe(200)
    expect(response.body.idpType).toBe('bceidbusiness')
  })

  it('accepts a bceidboth sign in that belongs to a business', async () => {
    signedInAs({ idp: 'bceidboth', bceid_business_guid: 'business-1' })

    const response = await request(createApp('/tenants', sharedService)).get(
      '/tenants',
    )

    expect(response.status).toBe(200)
    expect(response.body.idpType).toBe('bceidbusiness')
  })

  it('turns away a bceidboth sign in with no business', async () => {
    signedInAs({ idp: 'bceidboth' })

    const response = await request(createApp('/tenants', sharedService)).get(
      '/tenants',
    )

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('Unsupported identity provider')
  })

  it.each(['idir', 'azureidir'])(
    'treats %s as an IDIR sign in',
    async (provider) => {
      signedInAs({ idp: provider })

      const response = await request(createApp('/tenants', sharedService)).get(
        '/tenants',
      )

      expect(response.status).toBe(200)
      expect(response.body.idpType).toBe('idir')
    },
  )

  it('turns away a sign in we do not recognise', async () => {
    signedInAs({ idp: 'facebook' })

    const response = await request(createApp('/tenants', sharedService)).get(
      '/tenants',
    )

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('Unsupported identity provider')
  })

  it('lets a token with no provider through', async () => {
    signedInAs({})

    const response = await request(createApp('/tenants', sharedService)).get(
      '/tenants',
    )

    expect(response.status).toBe(200)
  })
})

describe('when a connected service calls a headless route', () => {
  const headless = { headlessAccess: true }
  const chefs = {
    id: 'ss-1',
    name: 'chefs',
    displayName: 'CHEFS',
    clientIdentifier: 'chefs-client',
    isActive: true,
    allowHeadlessOps: true,
  }

  const callHeadless = () =>
    request(createApp('/tenants', headless)).get('/tenants')

  it('lets the CSTAR web app in as usual', async () => {
    signedInAs({ aud: config.oidc.tmsAudience, idp: 'idir' })

    const response = await callHeadless()

    expect(response.status).toBe(200)
    expect(response.body.idpType).toBe('idir')
    expect(response.body.isHeadlessAccess).toBeUndefined()
    expect(mockFindSharedService).not.toHaveBeenCalled()
  })

  it('turns away a CSTAR web app user who is not IDIR', async () => {
    signedInAs({ aud: config.oidc.tmsAudience, idp: 'bceidbusiness' })

    const response = await callHeadless()

    expect(response.status).toBe(401)
    expect(response.body.message).toBe(
      'TMS endpoints require IDIR or Azure IDIR access',
    )
  })

  it.each(['idir', 'azureidir'])(
    'lets a %s user in through a service that is switched on',
    async (provider) => {
      signedInAs({ aud: 'chefs-client', idp: provider })
      mockFindSharedService.mockResolvedValueOnce(chefs)

      const response = await callHeadless()

      expect(response.status).toBe(200)
      expect(mockFindSharedService).toHaveBeenCalledWith('chefs-client')
      expect(response.body).toEqual({
        idpType: 'idir',
        isHeadlessAccess: true,
        headlessService: {
          id: 'ss-1',
          name: 'chefs',
          displayName: 'CHEFS',
          clientIdentifier: 'chefs-client',
        },
      })
    },
  )

  it.each([
    ['is not switched on', { ...chefs, allowHeadlessOps: false }],
    ['is inactive', { ...chefs, isActive: false }],
  ])('turns away a service that %s', async (_case, sharedService) => {
    signedInAs({ aud: 'chefs-client', idp: 'idir' })
    mockFindSharedService.mockResolvedValueOnce(sharedService)

    const response = await callHeadless()

    expect(response.status).toBe(403)
    expect(response.body).toEqual({
      name: 'Authorization Failure',
      message:
        'This connected service is not allowed to call CSTAR directly. Ask a CSTAR operations admin to enable it.',
      httpResponseCode: 403,
      errorMessage: 'Forbidden',
    })
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'Connected service is not allowed headless access',
      expect.objectContaining({ reason: 'headless_not_allowed' }),
    )
  })

  it('gives an app that is not registered the same 401 as other routes', async () => {
    signedInAs({ aud: 'some-other-app', idp: 'idir' })
    mockFindSharedService.mockResolvedValueOnce(null)

    const response = await callHeadless()

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('Error occurred during authentication')
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'JWT validation failed',
      expect.objectContaining({ reason: 'invalid_audience' }),
    )
  })

  it('gives a token that names no app a 401 without a lookup', async () => {
    signedInAs({ aud: undefined, idp: 'idir' })

    const response = await callHeadless()

    expect(response.status).toBe(401)
    expect(mockFindSharedService).not.toHaveBeenCalled()
  })

  it('turns away a BCeID user calling through a service', async () => {
    signedInAs({ aud: 'chefs-client', idp: 'bceidbusiness' })
    mockFindSharedService.mockResolvedValueOnce(chefs)

    const response = await callHeadless()

    expect(response.status).toBe(403)
    expect(response.body.message).toBe(
      'Only IDIR users can manage a tenant from a connected service.',
    )
  })

  it('still blocks you from looking at someone else', async () => {
    signedInAs({ aud: 'chefs-client', idir_user_guid: MY_USER_ID, idp: 'idir' })

    const response = await request(
      createApp('/users/:ssoUserId/tenants', headless),
    ).get('/users/SOMEONE-ELSE/tenants')

    expect(response.status).toBe(403)
    expect(mockFindSharedService).not.toHaveBeenCalled()
  })

  it('passes a failed service lookup on as a server error', async () => {
    signedInAs({ aud: 'chefs-client', idp: 'idir' })
    mockFindSharedService.mockRejectedValueOnce(new Error('db down'))

    const response = await callHeadless()

    expect(response.status).toBe(500)
  })
})

describe('when a service calls a web app only route', () => {
  const chefs = {
    id: 'ss-1',
    name: 'chefs',
    displayName: 'CHEFS',
    clientIdentifier: 'chefs-client',
    isActive: true,
    allowHeadlessOps: true,
  }

  const callWebAppOnly = () => request(createApp('/tenants')).get('/tenants')

  it('does not look up a service for the CSTAR web app', async () => {
    const response = await callWebAppOnly()

    expect(response.status).toBe(200)
    expect(mockFindSharedService).not.toHaveBeenCalled()
  })

  it('tells a switched on service to use the web app', async () => {
    signedInAs({ aud: 'chefs-client', idp: 'idir' })
    mockFindSharedService.mockResolvedValueOnce(chefs)

    const response = await callWebAppOnly()

    expect(response.status).toBe(403)
    expect(response.body).toEqual({
      name: 'Authorization Failure',
      message:
        'This operation cannot be performed from a connected service. Log in to the CSTAR web app to do this.',
      httpResponseCode: 403,
      errorMessage: 'Forbidden',
    })
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'Connected service called a route it cannot use',
      expect.objectContaining({
        reason: 'web_app_only',
        audience: 'chefs-client',
      }),
    )
  })

  it.each([
    ['is not switched on', { ...chefs, allowHeadlessOps: false }],
    ['is inactive', { ...chefs, isActive: false }],
  ])('tells a service that %s it is not allowed', async (_case, service) => {
    signedInAs({ aud: 'chefs-client', idp: 'idir' })
    mockFindSharedService.mockResolvedValueOnce(service)

    const response = await callWebAppOnly()

    expect(response.status).toBe(403)
    expect(response.body.message).toBe(
      'This connected service is not allowed to call CSTAR directly. Ask a CSTAR operations admin to enable it.',
    )
  })

  it('gives an unregistered app the same 401 as before', async () => {
    signedInAs({ aud: 'some-other-app', idp: 'idir' })
    mockFindSharedService.mockResolvedValueOnce(null)

    const response = await callWebAppOnly()

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('Error occurred during authentication')
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'JWT validation failed',
      expect.objectContaining({ reason: 'invalid_audience' }),
    )
  })

  it.each([
    ['no audience', undefined],
    ['a list of audiences', ['chefs-client', 'other']],
  ])('gives a token with %s a 401 without a lookup', async (_case, aud) => {
    signedInAs({ aud, idp: 'idir' })

    const response = await callWebAppOnly()

    expect(response.status).toBe(401)
    expect(mockFindSharedService).not.toHaveBeenCalled()
  })

  it('checks the app before the user in the URL', async () => {
    signedInAs({ aud: 'some-other-app', idir_user_guid: MY_USER_ID })
    mockFindSharedService.mockResolvedValueOnce(null)

    const response = await request(createApp('/users/:ssoUserId/tenants')).get(
      '/users/SOMEONE-ELSE/tenants',
    )

    expect(response.status).toBe(401)
  })

  it('passes a failed service lookup on as a server error', async () => {
    signedInAs({ aud: 'chefs-client', idp: 'idir' })
    mockFindSharedService.mockRejectedValueOnce(new Error('db down'))

    const response = await callWebAppOnly()

    expect(response.status).toBe(500)
  })

  it('leaves existing service routes alone', async () => {
    signedInAs({ aud: 'chefs-client', idp: 'idir' })

    const response = await request(
      createApp('/tenants', { sharedServiceAccess: true }),
    ).get('/tenants')

    expect(response.status).toBe(200)
    expect(mockFindSharedService).not.toHaveBeenCalled()
  })
})

describe('when a service account calls us', () => {
  const notify = {
    id: 'ss-2',
    name: 'notify',
    displayName: 'Notify',
    clientIdentifier: 'notify-client',
    serviceAccountClientIdentifier: 'notify-sa-client',
    isActive: true,
    allowHeadlessOps: true,
    allowServiceAccounts: true,
  }
  const serviceAccountRoute = {
    headlessAccess: true,
    serviceAccountAccess: true,
  }
  const serviceAccountToken = {
    aud: 'notify-sa-client',
    azp: 'notify-sa-client',
    sub: 'service-account-notify-sa-client',
  }

  const callServiceAccountRoute = () =>
    request(createApp('/tenants', serviceAccountRoute)).get('/tenants')

  beforeEach(() => {
    signedInAs(serviceAccountToken)
    mockFindServiceAccountService.mockResolvedValue(notify)
  })

  it('lets a switched on service account through and marks the request', async () => {
    const response = await callServiceAccountRoute()

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      isServiceAccountAccess: true,
      headlessService: {
        id: 'ss-2',
        name: 'notify',
        displayName: 'Notify',
        clientIdentifier: 'notify-client',
      },
    })
    expect(mockFindServiceAccountService).toHaveBeenCalledWith(
      'notify-sa-client',
    )
    expect(mockFindSharedService).not.toHaveBeenCalled()
  })

  it('accepts the CSTAR audience', async () => {
    signedInAs({ ...serviceAccountToken, aud: config.oidc.tmsAudience })

    const response = await callServiceAccountRoute()

    expect(response.status).toBe(200)
  })

  it.each([
    ['another audience', 'some-other-app'],
    ['no audience', undefined],
    ['a list of audiences', ['notify-sa-client', 'other']],
  ])('turns away a token with %s', async (_case, aud) => {
    signedInAs({ ...serviceAccountToken, aud })

    const response = await callServiceAccountRoute()

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('Error occurred during authentication')
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'Service account token has the wrong audience',
      expect.objectContaining({
        reason: 'invalid_audience',
        clientIdentifier: 'notify-sa-client',
      }),
    )
  })

  it('handles a token with no client as before, without a lookup', async () => {
    signedInAs({ aud: config.oidc.tmsAudience })

    const response = await callServiceAccountRoute()

    expect(response.status).toBe(401)
    expect(response.body.message).toBe(
      'TMS endpoints require IDIR or Azure IDIR access',
    )
    expect(mockFindServiceAccountService).not.toHaveBeenCalled()
  })

  it('handles a client that is not a registered service account as before', async () => {
    mockFindServiceAccountService.mockResolvedValueOnce(null)

    const response = await callServiceAccountRoute()

    expect(response.status).toBe(401)
    expect(mockFindSharedService).toHaveBeenCalledWith('notify-sa-client')
    expect(mockLoggerWarn).not.toHaveBeenCalledWith(
      expect.stringContaining('Service account'),
      expect.anything(),
    )
  })

  it('lets other tokens with no user through a route that also allows service accounts', async () => {
    signedInAs({ aud: 'chefs-client', azp: 'chefs-client' })
    mockFindServiceAccountService.mockResolvedValueOnce(null)

    const response = await request(
      createApp('/tenants', {
        sharedServiceAccess: true,
        serviceAccountAccess: true,
      }),
    ).get('/tenants')

    expect(response.status).toBe(200)
    expect(response.body.isServiceAccountAccess).toBeUndefined()
  })

  it.each([
    ['service accounts are off', { ...notify, allowServiceAccounts: false }],
    ['headless access is off', { ...notify, allowHeadlessOps: false }],
    ['the service is inactive', { ...notify, isActive: false }],
  ])('says it is not allowed when %s', async (_case, service) => {
    mockFindServiceAccountService.mockResolvedValueOnce(service)

    const response = await callServiceAccountRoute()

    expect(response.status).toBe(403)
    expect(response.body).toEqual({
      name: 'Authorization Failure',
      message:
        'This connected service is not allowed to call CSTAR with a service account. Ask a CSTAR operations admin to turn on headless access and service accounts for it.',
      httpResponseCode: 403,
      errorMessage: 'Forbidden',
    })
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'Connected service is not allowed service account access',
      expect.objectContaining({
        reason: 'service_account_not_allowed',
        clientIdentifier: 'notify-sa-client',
      }),
    )
  })

  it('only allows reads', async () => {
    const response = await request(
      createApp('/tenants', serviceAccountRoute),
    ).post('/tenants')

    expect(response.status).toBe(403)
    expect(response.body.message).toBe(
      'Service accounts can only read data from CSTAR. Use a token for a signed-in user to make changes.',
    )
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      'Service account access is read only',
      expect.objectContaining({
        reason: 'service_account_read_only',
        clientIdentifier: 'notify-sa-client',
      }),
    )
  })

  it.each([
    ['a headless route', { headlessAccess: true }],
    ['a service route', { sharedServiceAccess: true }],
    ['a web app route', undefined],
  ])(
    'tells a known service account it cannot use %s',
    async (_case, options) => {
      const response = await request(createApp('/tenants', options)).get(
        '/tenants',
      )

      expect(response.status).toBe(403)
      expect(response.body.message).toBe(
        "This request cannot be made with a service account. Service accounts can only list a tenant's groups and a group's members.",
      )
      expect(mockLoggerWarn).toHaveBeenCalledWith(
        'Service account called a route it cannot use',
        expect.objectContaining({
          reason: 'service_account_route_not_allowed',
          clientIdentifier: 'notify-sa-client',
        }),
      )
    },
  )

  it('leaves other tokens with no user as they were on service routes', async () => {
    signedInAs({ azp: 'chefs-client' })
    mockFindServiceAccountService.mockResolvedValueOnce(null)

    const response = await request(
      createApp('/tenants', { sharedServiceAccess: true }),
    ).get('/tenants')

    expect(response.status).toBe(200)
  })

  it('does not look up a service account for a user token', async () => {
    signedInAs({ ...serviceAccountToken, idp: 'idir' })

    const response = await callServiceAccountRoute()

    expect(response.status).toBe(401)
    expect(mockFindServiceAccountService).not.toHaveBeenCalled()
  })

  it('passes a failed lookup on as a server error', async () => {
    mockFindServiceAccountService.mockRejectedValueOnce(new Error('db down'))

    const response = await callServiceAccountRoute()

    expect(response.status).toBe(500)
  })

  describe('on a route only for service accounts', () => {
    const serviceAccountOnlyRoute = {
      serviceAccountAccess: true,
      serviceAccountOnly: true,
    }
    const callServiceAccountOnlyRoute = () =>
      request(createApp('/members', serviceAccountOnlyRoute)).get('/members')

    it('lets a switched on service account through', async () => {
      const response = await callServiceAccountOnlyRoute()

      expect(response.status).toBe(200)
      expect(response.body.isServiceAccountAccess).toBe(true)
    })

    it.each([
      ['a CSTAR web app user', { idir_user_guid: MY_USER_ID, idp: 'idir' }],
      [
        'a connected service user',
        { aud: 'chefs-client', idir_user_guid: MY_USER_ID, idp: 'idir' },
      ],
      ['a token with no user that is not a service account', { aud: 'x' }],
    ])('turns away %s', async (_case, token) => {
      signedInAs(token)
      mockFindServiceAccountService.mockResolvedValueOnce(null)

      const response = await callServiceAccountOnlyRoute()

      expect(response.status).toBe(403)
      expect(response.body.message).toBe(
        'Only service accounts can use this request. To see the members of a group as a signed-in user, get the group with expand=groupUsers.',
      )
      expect(mockLoggerWarn).toHaveBeenCalledWith(
        'User token called a service account only route',
        expect.objectContaining({ reason: 'service_account_only' }),
      )
    })
  })
})

describe('how the token check is set up', () => {
  it('checks the token audience in our own code', () => {
    createApp('/tenants')

    expect(mockJwtOptions.audience).toBeUndefined()
    expect(mockJwtOptions.issuer).toBe(config.oidc.issuer)
    expect(mockJwtOptions.algorithms).toEqual(['RS256'])
  })

  describe('pulling the token out of the request', () => {
    const getToken = () =>
      mockJwtOptions.getToken as (req: express.Request) => string

    beforeEach(() => {
      createApp('/tenants')
    })

    it('finds the token after the word Bearer', () => {
      const req = {
        headers: { authorization: 'Bearer abc123' },
      } as unknown as express.Request

      expect(getToken()(req)).toBe('abc123')
    })

    it.each([
      ['no authorization header', {}],
      ['a scheme we do not use', { authorization: 'Basic abc123' }],
      ['nothing after the word Bearer', { authorization: 'Bearer' }],
    ])('refuses when there is %s', (_label, headers) => {
      const req = { headers } as unknown as express.Request

      expect(() => getToken()(req)).toThrow(UnauthorizedError)
    })
  })

  it('treats a failure to fetch the signing key as a sign in failure', () => {
    createApp('/tenants')
    const handleSigningKeyError = mockJwksOptions.handleSigningKeyError as (
      err: Error,
      callback: (err: unknown) => void,
    ) => void
    const callback = jest.fn()

    handleSigningKeyError(new Error('jwks unreachable'), callback)

    expect(logger.error).toHaveBeenCalledWith(
      'JWT signing key lookup failed',
      expect.objectContaining({ reason: 'jwks_error' }),
    )
    expect(callback).toHaveBeenCalledWith(expect.any(UnauthorizedError))
  })
})

describe('checking the token was read', () => {
  function createExtractApp() {
    const app = express()
    app.get('/me', checkJwt(), extractOidcSub, (_req, res) => {
      res.status(200).send({ ok: true })
    })
    return app
  }

  it('lets the request continue when we have a token', async () => {
    const response = await request(createExtractApp()).get('/me')

    expect(response.status).toBe(200)
  })

  it('stops the request when there is no token', async () => {
    mockJwtBehaviour = (_req, _res, next) => next()

    const response = await request(createExtractApp()).get('/me')

    expect(response.status).toBe(401)
    expect(response.body).toEqual({
      name: 'Unauthorized',
      message: 'Error occurred during authentication',
      httpResponseCode: 401,
      errorMessage: 'Unauthorized',
    })
  })
})

describe('the catch all for sign in errors', () => {
  function createErrorApp(error: unknown) {
    const app = express()
    app.get('/boom', (_req, _res, next) => next(error))
    app.use(jwtErrorHandler)
    return app
  }

  it('turns a sign in error into a 401', async () => {
    const response = await request(
      createErrorApp(new UnauthorizedError('jwt expired')),
    ).get('/boom')

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('Error occurred during authentication')
  })

  it('leaves other errors alone', async () => {
    const response = await request(createErrorApp(new Error('db down'))).get(
      '/boom',
    )

    expect(response.status).toBe(500)
  })
})
