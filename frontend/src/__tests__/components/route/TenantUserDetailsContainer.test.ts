import { render, screen, waitFor } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type AppConfig, ref } from 'vue'
import {
  makeSsoUser,
  makeTenant,
  makeUser,
  makeUserIdir,
} from '@/__tests__/__factories__'

import TenantUserDetailsContainer from '@/components/route/TenantUserDetailsContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { toTenantId } from '@/models/tenant.model'
import { toUserId, User } from '@/models/user.model'
import vuetify from '@/plugins/vuetify'
import { useTenantStore } from '@/stores/useTenantStore'

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

const renderComponent = ({
  tenantId = 'tenantIdDefault',
  userId = 'userIdDefault',
  errorHandler,
}: {
  tenantId?: string
  userId?: string
  errorHandler?: AppConfig['errorHandler']
} = {}) =>
  render(TenantUserDetailsContainer, {
    props: {
      tenantId: toTenantId(tenantId),
      userId: toUserId(userId),
    },
    global: {
      plugins: [vuetify],
      config: { errorHandler },
    },
  })

describe('TenantUserDetailsContainer.vue', () => {
  let tenantStore: ReturnType<typeof useTenantStore>
  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())

    tenantStore = useTenantStore()
    tenantStore.tenants = [
      makeTenant({
        id: toTenantId('tenantIdDefault'),
        users: [
          makeUser({
            id: toUserId('userIdDefault'),
            groups: [],
          }),
        ],
      }),
    ]

    tenantStore.fetchTenantUser = vi.fn().mockResolvedValue(undefined)

    notificationMock = {
      messages: ref([]),
      dismiss: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
    }

    vi.mocked(useNotification).mockReturnValue(notificationMock)
  })

  describe('initialization', () => {
    it('fetches the tenant user on mount', () => {
      renderComponent()

      expect(tenantStore.fetchTenantUser).toHaveBeenCalledExactlyOnceWith(
        toTenantId('tenantIdDefault'),
        toUserId('userIdDefault'),
      )
    })

    it('does not display user details until loading completes', async () => {
      const tenantUser = makeUser({
        id: toUserId('userIdDefault'),
        groups: [],
      })
      let resolveFetch!: (user: User) => void

      tenantStore.fetchTenantUser = vi.fn(
        () =>
          new Promise<User>((resolve) => {
            resolveFetch = resolve
          }),
      )

      renderComponent()

      expect(
        screen.queryByRole('heading', { name: /^User details:/ }),
      ).not.toBeInTheDocument()

      resolveFetch(tenantUser)

      expect(
        await screen.findByRole('heading', { name: /^User details:/ }),
      ).toBeVisible()
    })

    it('shows an error notification when fetching fails', async () => {
      tenantStore.fetchTenantUser = vi
        .fn()
        .mockRejectedValue(new Error('message'))

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Error loading user information',
        )
      })
    })
  })

  describe('user details', () => {
    it('displays the requested tenant and user', async () => {
      const tenantUser = makeUserIdir({
        id: toUserId('userId'),
        groups: [],
        ssoUser: makeSsoUser({
          firstName: 'firstName',
          lastName: 'lastName',
          displayName: 'displayName',
          email: 'email',
        }),
      })

      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          name: 'tenantName',
          users: [tenantUser],
        }),
      ]

      renderComponent({ tenantId: 'tenantId', userId: 'userId' })

      expect(
        await screen.findByRole('heading', {
          name: 'User details: firstName lastName',
        }),
      ).toBeVisible()
      expect(screen.getByText('tenantName')).toBeVisible()
      expect(screen.getByText('email')).toBeVisible()
    })

    it('displays only the requested user when several exist', async () => {
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [
            makeUserIdir({
              id: toUserId('userId1'),
              groups: [],
              ssoUser: makeSsoUser({
                firstName: 'firstName1',
                lastName: 'lastName1',
              }),
            }),
            makeUserIdir({
              id: toUserId('userId2'),
              groups: [],
              ssoUser: makeSsoUser({
                firstName: 'firstName2',
                lastName: 'lastName2',
              }),
            }),
          ],
        }),
      ]

      renderComponent({ tenantId: 'tenantId', userId: 'userId2' })

      expect(
        await screen.findByRole('heading', {
          name: 'User details: firstName2 lastName2',
        }),
      ).toBeVisible()
      expect(
        screen.queryByRole('heading', {
          name: 'User details: firstName1 lastName1',
        }),
      ).not.toBeInTheDocument()
    })
  })

  describe('missing data', () => {
    it('reports an error when the tenant cannot be found', async () => {
      tenantStore.tenants = []
      const errorHandler = vi.fn()

      renderComponent({
        tenantId: 'missingTenant',
        errorHandler,
      })

      await waitFor(() => {
        expect(errorHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            userMessage: 'Error loading tenant information',
          }),
          expect.anything(),
          expect.any(String),
        )
      })
    })

    it('reports an error when the user cannot be found', async () => {
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [],
        }),
      ]
      const errorHandler = vi.fn()

      renderComponent({
        tenantId: 'tenantId',
        userId: 'missingUser',
        errorHandler,
      })

      await waitFor(() => {
        expect(errorHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            userMessage: 'Error loading user information',
          }),
          expect.anything(),
          expect.any(String),
        )
      })
    })
  })
})
