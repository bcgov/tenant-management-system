import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

import { createAppRouter } from '@/router'
import { useAuthStore } from '@/stores/useAuthStore'
import {
  currentUserIsBceid,
  currentUserIsOperationsAdmin,
} from '@/utils/permissions'

vi.mock('@/stores/useAuthStore', () => ({ useAuthStore: vi.fn() }))
vi.mock('@/utils/permissions', () => ({
  currentUserIsBceid: vi.fn(),
  currentUserIsOperationsAdmin: vi.fn(),
}))

interface TestUser {
  admin?: boolean
  authenticated: boolean
  bceid?: boolean
}

const ANONYMOUS: TestUser = { authenticated: false }
const IDIR_ADMIN: TestUser = { admin: true, authenticated: true }

const setUser = (user: TestUser) => {
  vi.mocked(useAuthStore).mockReturnValue({
    isAuthenticated: user.authenticated,
  } as ReturnType<typeof useAuthStore>)

  vi.mocked(currentUserIsBceid).mockReturnValue(!!user.bceid)
  vi.mocked(currentUserIsOperationsAdmin).mockReturnValue(!!user.admin)
}

const createTestRouter = () => createAppRouter(createMemoryHistory())

describe('Vue Router', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setUser(IDIR_ADMIN)
  })

  it('loads bceid landing page', async () => {
    const router = createTestRouter()

    await router.push('/bceid')

    expect(router.currentRoute.value.path).toBe('/bceid')
  })

  it('loads landing page for anonymous users', async () => {
    setUser(ANONYMOUS)
    const router = createTestRouter()

    await router.push('/')

    expect(router.currentRoute.value.path).toBe('/')
  })

  it('redirects settings to settings/requests', async () => {
    const router = createTestRouter()

    await router.push('/settings')

    expect(router.currentRoute.value.path).toBe('/settings/requests')
  })

  it.each(['/settings/requests', '/settings/services', '/tenants'])(
    'navigates to unparameterized route %s',
    async (route) => {
      const router = createTestRouter()

      await router.push(route)

      expect(router.currentRoute.value.path).toBe(route)
    },
  )

  it.each([
    ['/tenants/tenantId', { tenantId: 'tenantId' }],
    ['/tenants/tenantId/groups', { tenantId: 'tenantId' }],
    [
      '/tenants/tenantId/groups/groupId',
      { groupId: 'groupId', tenantId: 'tenantId' },
    ],
    [
      '/tenants/tenantId/groups/groupId/members',
      { groupId: 'groupId', tenantId: 'tenantId' },
    ],
    [
      '/tenants/tenantId/groups/groupId/roles',
      { groupId: 'groupId', tenantId: 'tenantId' },
    ],
    ['/tenants/tenantId/services', { tenantId: 'tenantId' }],
    ['/tenants/tenantId/users', { tenantId: 'tenantId' }],
    [
      '/tenants/tenantId/users/userId',
      { tenantId: 'tenantId', userId: 'userId' },
    ],
  ])('navigates to %s with params %o', async (path, params) => {
    const router = createTestRouter()

    await router.push(path)

    expect(router.currentRoute.value.path).toBe(path)
    expect(router.currentRoute.value.params).toMatchObject(params)
  })

  it('redirects unknown routes to home', async () => {
    setUser(ANONYMOUS)
    const router = createTestRouter()

    await router.push('/this/does/not/exist')

    expect(router.currentRoute.value.path).toBe('/')
  })
})

describe('Route Configuration', () => {
  const router = createTestRouter()

  it('has correct route definitions', () => {
    const paths = router.getRoutes().map((route) => route.path)

    expect(paths).toContain('/')
    expect(paths).toContain('/settings')
    expect(paths).toContain('/settings/requests')
    expect(paths).toContain('/settings/services')
    expect(paths).toContain('/tenants')
    expect(paths).toContain('/tenants/:tenantId')
    expect(paths).toContain('/tenants/:tenantId/groups/:groupId')
    expect(paths).toContain('/tenants/:tenantId/users/:userId')
  })

  it('has props enabled for parameterized routes', () => {
    const routeList = router.getRoutes()
    const groupRoute = routeList.find(
      (route) => route.path === '/tenants/:tenantId/groups/:groupId',
    )
    const tenantRoute = routeList.find(
      (route) => route.path === '/tenants/:tenantId',
    )
    const tenantUserRoute = routeList.find(
      (route) => route.path === '/tenants/:tenantId/users/:userId',
    )

    expect(groupRoute?.props).toEqual({ default: true })
    expect(tenantRoute?.props).toEqual({ default: true })
    expect(tenantUserRoute?.props).toEqual({ default: true })
  })
})

describe('Router guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const cases: [string, string, string, TestUser][] = [
    ['anonymous', '/tenants', '/', ANONYMOUS],
    ['anonymous', '/settings', '/', ANONYMOUS],
    ['anonymous', '/bceid', '/bceid', ANONYMOUS],
    ['bceid', '/tenants', '/bceid', { authenticated: true, bceid: true }],
    ['bceid', '/', '/bceid', { authenticated: true, bceid: true }],
    ['idir', '/', '/tenants', { authenticated: true }],
    ['idir', '/tenants', '/tenants', { authenticated: true }],
    ['idir non-admin', '/settings', '/tenants', { authenticated: true }],
    ['idir admin', '/settings', '/settings/requests', IDIR_ADMIN],
  ]

  it.each(cases)('%s visiting %s ends at %s', async (_name, from, to, user) => {
    setUser(user)
    const router = createTestRouter()

    await router.push(from)

    expect(router.currentRoute.value.path).toBe(to)
  })
})
