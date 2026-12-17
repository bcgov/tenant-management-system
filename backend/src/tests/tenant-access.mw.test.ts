import { Request, Response, NextFunction } from 'express'
import { checkTenantAccess } from '../common/tenant-access.mw'
import { tenantRepository } from '../repositories/tenant.repository'
import { config } from '../services/config.service'
import logger from '../common/logger'
import * as metrics from '../common/metrics'

jest.mock('../repositories/tenant.repository')
jest.mock('../common/db.connection', () => ({
  connection: { manager: { transaction: jest.fn() } },
}))

const mockRepository = tenantRepository as jest.Mocked<typeof tenantRepository>

function createMockResponse(): jest.Mocked<Response> {
  const res = {} as jest.Mocked<Response>
  res.status = jest.fn().mockReturnValue(res)
  res.send = jest.fn().mockReturnValue(res)
  res.json = jest.fn().mockReturnValue(res)
  return res
}

describe('checkTenantAccess', () => {
  let res: jest.Mocked<Response>
  let next: NextFunction

  beforeEach(() => {
    jest.clearAllMocks()
    res = createMockResponse()
    next = jest.fn()
  })

  it('allows the request through when the user has access to the tenant', async () => {
    mockRepository.checkUserTenantAccess.mockResolvedValue(true)
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: { idir_user_guid: 'user-1' },
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(next).toHaveBeenCalledWith()
    expect(res.status).not.toHaveBeenCalled()
  })

  it('denies the request when the user does not have access to the tenant', async () => {
    mockRepository.checkUserTenantAccess.mockResolvedValue(false)
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: { idir_user_guid: 'user-1' },
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('counts a denied request as a tenant access refusal', async () => {
    const countRefusedRequest = jest.spyOn(metrics, 'countRefusedRequest')
    mockRepository.checkUserTenantAccess.mockResolvedValue(false)
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: { idir_user_guid: 'user-1' },
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(countRefusedRequest).toHaveBeenCalledWith('tenant_access_denied')
    countRefusedRequest.mockRestore()
  })

  it('denies the request when there is no user id on the token', async () => {
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: {},
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(mockRepository.checkUserTenantAccess).not.toHaveBeenCalled()
  })

  it('denies shared service requests that are missing a client identifier', async () => {
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: { idir_user_guid: 'user-1' },
      isSharedServiceAccess: true,
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(
      mockRepository.checkIfTenantHasSharedServiceAccess,
    ).not.toHaveBeenCalled()
  })

  it('denies shared service requests when the service is not authorized for the tenant', async () => {
    mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(false)
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: { idir_user_guid: 'user-1', aud: 'some-other-client' },
      isSharedServiceAccess: true,
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(mockRepository.checkUserTenantAccess).not.toHaveBeenCalled()
  })

  it('denies the request using the documented error body', async () => {
    mockRepository.checkUserTenantAccess.mockResolvedValue(false)
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: { idir_user_guid: 'user-1' },
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(res.json).toHaveBeenCalledWith({
      name: 'Authorization Failure',
      message:
        'Access denied: User does not have required roles for tenant: tenant-1',
      httpResponseCode: 403,
      errorMessage: 'Forbidden',
    })
  })

  it('passes unexpected errors to the next error handler instead of responding directly', async () => {
    mockRepository.checkUserTenantAccess.mockRejectedValue(new Error('db down'))
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: { idir_user_guid: 'user-1' },
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(next).toHaveBeenCalledWith(expect.any(Error))
    expect(res.status).not.toHaveBeenCalled()
  })

  describe('when an operations admin uses a tenant they are not a member of', () => {
    const TMS_AUDIENCE = 'tms-audience'
    const originalAudience = config.oidc.tmsAudience
    const ownerRoles = ['TMS.TENANT_OWNER']
    let warn: jest.SpyInstance

    const opsAdminRequest = (overrides: Record<string, unknown> = {}) =>
      ({
        method: 'POST',
        route: { path: '/v1/tenants/:tenantId/groups' },
        params: { tenantId: 'tenant-1' },
        idpType: 'idir',
        decodedJwt: {
          aud: TMS_AUDIENCE,
          idir_user_guid: 'ops-1',
          display_name: 'Ops Admin',
          client_roles: ['TMS.OPERATIONS_ADMIN'],
        },
        ...overrides,
      }) as unknown as Request

    beforeEach(() => {
      config.oidc.tmsAudience = TMS_AUDIENCE
      warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined)
      mockRepository.checkUserTenantAccess.mockResolvedValue(false)
      mockRepository.checkIfTenantExists.mockResolvedValue(true)
    })

    afterEach(() => {
      config.oidc.tmsAudience = originalAudience
      warn.mockRestore()
    })

    it('allows the request and writes an ops admin override log line', async () => {
      await checkTenantAccess(ownerRoles)(opsAdminRequest(), res, next)

      expect(next).toHaveBeenCalledWith()
      expect(res.status).not.toHaveBeenCalled()
      expect(mockRepository.checkIfTenantExists).toHaveBeenCalledWith(
        'tenant-1',
      )
      expect(warn).toHaveBeenCalledWith('Ops admin override', {
        ssoUserId: 'ops-1',
        name: 'Ops Admin',
        tenantId: 'tenant-1',
        method: 'POST',
        route: '/v1/tenants/:tenantId/groups',
      })
    })

    it('counts the override by route', async () => {
      const countOverride = jest.spyOn(metrics, 'countOpsAdminOverride')

      await checkTenantAccess(ownerRoles)(opsAdminRequest(), res, next)

      expect(countOverride).toHaveBeenCalledWith('/v1/tenants/:tenantId/groups')
      countOverride.mockRestore()
    })

    it('does not use the override when the operations admin is a member with the right role', async () => {
      mockRepository.checkUserTenantAccess.mockResolvedValue(true)

      await checkTenantAccess(ownerRoles)(opsAdminRequest(), res, next)

      expect(next).toHaveBeenCalledWith()
      expect(mockRepository.checkIfTenantExists).not.toHaveBeenCalled()
      expect(warn).not.toHaveBeenCalled()
    })

    it('denies the request when the tenant does not exist', async () => {
      mockRepository.checkIfTenantExists.mockResolvedValue(false)

      await checkTenantAccess(ownerRoles)(opsAdminRequest(), res, next)

      expect(res.status).toHaveBeenCalledWith(403)
      expect(next).not.toHaveBeenCalled()
      expect(warn).not.toHaveBeenCalledWith(
        'Ops admin override',
        expect.anything(),
      )
      expect(warn).toHaveBeenCalledWith(
        'Tenant access check failed',
        expect.objectContaining({
          route: '/v1/tenants/:tenantId/groups',
          userId: 'ops-1',
          audience: TMS_AUDIENCE,
        }),
      )
    })

    it.each([
      [
        'the token is for another service',
        {
          decodedJwt: {
            aud: 'chefs-client',
            idir_user_guid: 'ops-1',
            client_roles: ['TMS.OPERATIONS_ADMIN'],
          },
        },
      ],
      [
        'the user does not have the operations admin role',
        {
          decodedJwt: {
            aud: TMS_AUDIENCE,
            idir_user_guid: 'user-1',
            client_roles: [],
          },
        },
      ],
      ['the user is not an IDIR user', { idpType: 'bceidbusiness' }],
      ['the call comes from a connected service', { isHeadlessAccess: true }],
    ])('denies the request when %s', async (_reason, overrides) => {
      await checkTenantAccess(ownerRoles)(opsAdminRequest(overrides), res, next)

      expect(res.status).toHaveBeenCalledWith(403)
      expect(next).not.toHaveBeenCalled()
      expect(mockRepository.checkIfTenantExists).not.toHaveBeenCalled()
      expect(warn).not.toHaveBeenCalledWith(
        'Ops admin override',
        expect.anything(),
      )
    })

    it('denies a service account even when no role is needed', async () => {
      await checkTenantAccess(ownerRoles)(
        opsAdminRequest({ isServiceAccountAccess: true }),
        res,
        next,
      )

      expect(res.status).toHaveBeenCalledWith(403)
      expect(mockRepository.checkUserTenantAccess).not.toHaveBeenCalled()
      expect(warn).not.toHaveBeenCalledWith(
        'Ops admin override',
        expect.anything(),
      )
    })
  })

  describe('when a connected service calls a headless route', () => {
    const headlessRequest = (params: Record<string, string> = {}) =>
      ({
        params: { tenantId: 'tenant-1', ...params },
        decodedJwt: { idir_user_guid: 'user-1', aud: 'chefs-client' },
        isHeadlessAccess: true,
        headlessService: {
          id: 'ss-1',
          name: 'chefs',
          displayName: 'CHEFS',
          clientIdentifier: 'chefs-client',
        },
      }) as unknown as Request

    const expectForbiddenWith = (message: string) => {
      expect(res.status).toHaveBeenCalledWith(403)
      expect(res.json).toHaveBeenCalledWith({
        name: 'Authorization Failure',
        message,
        httpResponseCode: 403,
        errorMessage: 'Forbidden',
      })
      expect(next).not.toHaveBeenCalled()
    }

    it('lets a member through when the tenant uses the service', async () => {
      mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(true)
      mockRepository.checkUserTenantAccess.mockResolvedValue(true)

      await checkTenantAccess([])(headlessRequest(), res, next)

      expect(
        mockRepository.checkIfTenantHasSharedServiceAccess,
      ).toHaveBeenCalledWith('tenant-1', 'chefs-client')
      expect(mockRepository.checkUserTenantAccess).toHaveBeenCalledWith(
        'tenant-1',
        'user-1',
        [],
      )
      expect(next).toHaveBeenCalledWith()
    })

    it('turns the call away when the tenant does not use the service', async () => {
      mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(
        false,
      )

      await checkTenantAccess([])(headlessRequest(), res, next)

      expectForbiddenWith(
        'This tenant does not use CHEFS. A tenant owner can add CHEFS to the tenant in the CSTAR web app.',
      )
      expect(mockRepository.checkUserTenantAccess).not.toHaveBeenCalled()
    })

    it.each([
      [[], 'You must be a member of this tenant to do this.'],
      [undefined, 'You must be a member of this tenant to do this.'],
      [
        ['TMS.TENANT_OWNER'],
        'You need the Tenant Owner role in this tenant to do this.',
      ],
      [
        ['TMS.TENANT_OWNER', 'TMS.USER_ADMIN'],
        'You need the Tenant Owner or User Admin role in this tenant to do this.',
      ],
      [
        ['CUSTOM_ROLE'],
        'You need the CUSTOM_ROLE role in this tenant to do this.',
      ],
    ])(
      'explains which role is missing when the roles needed are %p',
      async (requiredRoles, message) => {
        mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(
          true,
        )
        mockRepository.checkUserTenantAccess.mockResolvedValue(false)

        await checkTenantAccess(requiredRoles)(headlessRequest(), res, next)

        expectForbiddenWith(message)
      },
    )

    it('turns the call away when there is no tenant in the URL', async () => {
      const req = headlessRequest()
      req.params = {}

      await checkTenantAccess([])(req, res, next)

      expectForbiddenWith('Missing tenant ID or user ID')
      expect(
        mockRepository.checkIfTenantHasSharedServiceAccess,
      ).not.toHaveBeenCalled()
    })
  })

  describe('when a service account calls', () => {
    const serviceAccountRequest = () =>
      ({
        params: { tenantId: 'tenant-1' },
        decodedJwt: { azp: 'notify-sa-client', aud: 'notify-sa-client' },
        isServiceAccountAccess: true,
        headlessService: {
          id: 'ss-2',
          name: 'notify',
          displayName: 'Notify',
          clientIdentifier: 'notify-client',
        },
      }) as unknown as Request

    it('lets it through when the tenant uses the service, without a member check', async () => {
      mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(true)

      await checkTenantAccess([])(serviceAccountRequest(), res, next)

      expect(
        mockRepository.checkIfTenantHasSharedServiceAccess,
      ).toHaveBeenCalledWith('tenant-1', 'notify-client')
      expect(mockRepository.checkUserTenantAccess).not.toHaveBeenCalled()
      expect(next).toHaveBeenCalledWith()
    })

    it('turns it away when the tenant does not use the service', async () => {
      mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(
        false,
      )

      await checkTenantAccess([])(serviceAccountRequest(), res, next)

      expect(res.status).toHaveBeenCalledWith(403)
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'This tenant does not use Notify. A tenant owner can add Notify to the tenant in the CSTAR web app.',
        }),
      )
      expect(next).not.toHaveBeenCalled()
    })

    it('turns it away from a route that needs a tenant role', async () => {
      mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(true)

      await checkTenantAccess(['TMS.TENANT_OWNER'])(
        serviceAccountRequest(),
        res,
        next,
      )

      expect(res.status).toHaveBeenCalledWith(403)
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            "This request cannot be made with a service account. Service accounts can only list a tenant's groups and a group's members.",
        }),
      )
      expect(mockRepository.checkUserTenantAccess).not.toHaveBeenCalled()
    })
  })

  it('does not check the service link for CSTAR web app calls', async () => {
    mockRepository.checkUserTenantAccess.mockResolvedValue(true)
    const req = {
      params: { tenantId: 'tenant-1' },
      decodedJwt: { idir_user_guid: 'user-1', aud: 'tms-audience' },
    } as unknown as Request

    await checkTenantAccess()(req, res, next)

    expect(
      mockRepository.checkIfTenantHasSharedServiceAccess,
    ).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith()
  })

  describe('for search, which only checks connected services', () => {
    const searchOptions = { headlessOnly: true, tenantIdFromQuery: true }
    const adminRoles = ['TMS.TENANT_OWNER', 'TMS.USER_ADMIN']
    const headlessSearch = (query: Record<string, string>) =>
      ({
        params: {},
        query,
        decodedJwt: { idir_user_guid: 'user-1', aud: 'chefs-client' },
        isHeadlessAccess: true,
        headlessService: {
          id: 'ss-1',
          name: 'chefs',
          displayName: 'CHEFS',
          clientIdentifier: 'chefs-client',
        },
      }) as unknown as Request

    it('lets web app searches through without any check', async () => {
      const req = {
        params: {},
        query: { email: 'sam@gov.bc.ca' },
        decodedJwt: { idir_user_guid: 'user-1' },
      } as unknown as Request

      await checkTenantAccess(adminRoles, searchOptions)(req, res, next)

      expect(next).toHaveBeenCalledWith()
      expect(mockRepository.checkUserTenantAccess).not.toHaveBeenCalled()
    })

    it('asks a connected service for a tenant when none is sent', async () => {
      await checkTenantAccess(adminRoles, searchOptions)(
        headlessSearch({ email: 'sam@gov.bc.ca' }),
        res,
        next,
      )

      expect(res.status).toHaveBeenCalledWith(400)
      expect(res.json).toHaveBeenCalledWith({
        name: 'Bad Request',
        message:
          'Searching from a connected service needs a tenant. Add tenantId to the request.',
        httpResponseCode: 400,
        errorMessage: 'Bad Request',
      })
      expect(next).not.toHaveBeenCalled()
    })

    it('checks the tenant from the query for a connected service', async () => {
      mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(true)
      mockRepository.checkUserTenantAccess.mockResolvedValue(true)

      await checkTenantAccess(adminRoles, searchOptions)(
        headlessSearch({ email: 'sam@gov.bc.ca', tenantId: 'tenant-1' }),
        res,
        next,
      )

      expect(
        mockRepository.checkIfTenantHasSharedServiceAccess,
      ).toHaveBeenCalledWith('tenant-1', 'chefs-client')
      expect(mockRepository.checkUserTenantAccess).toHaveBeenCalledWith(
        'tenant-1',
        'user-1',
        adminRoles,
      )
      expect(next).toHaveBeenCalledWith()
    })

    it('refuses a plain member searching through a connected service', async () => {
      mockRepository.checkIfTenantHasSharedServiceAccess.mockResolvedValue(true)
      mockRepository.checkUserTenantAccess.mockResolvedValue(false)

      await checkTenantAccess(adminRoles, searchOptions)(
        headlessSearch({ email: 'sam@gov.bc.ca', tenantId: 'tenant-1' }),
        res,
        next,
      )

      expect(res.status).toHaveBeenCalledWith(403)
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'You need the Tenant Owner or User Admin role in this tenant to do this.',
        }),
      )
    })
  })
})
