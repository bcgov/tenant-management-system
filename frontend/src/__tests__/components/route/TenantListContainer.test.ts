import { render, screen, waitFor } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  makeSsoUser,
  makeTenant,
  makeTenantRequest,
  makeUser,
} from '@/__tests__/__factories__'
import { createMockAuthStore } from '@/__tests__/__helpers__/useAuthStore.mock'
import {
  mockTenantRequestStore,
  mockTenantRequestStoreCreateTenantRequest,
  mockTenantRequestStoreFetchPendingTenantRequests,
  mockTenantRequestStoreError,
} from '@/__tests__/__helpers__/useTenantRequestStore.mock'
import {
  mockTenantStore,
  mockTenantStoreFetchError,
  mockTenantStoreFetchTenants,
} from '@/__tests__/__helpers__/useTenantStore.mock'

import TenantListContainer from '@/components/route/TenantListContainer.vue'
import { DomainError } from '@/errors/domain/DomainError'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import { toSsoUserId } from '@/models/ssouser.model'
import vuetify from '@/plugins/vuetify'
import { MINISTRIES } from '@/utils/constants'

let currentAuthStore = createMockAuthStore()

vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: () => currentAuthStore,
}))

const mockError = vi.fn()
const mockSuccess = vi.fn()

vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({
    success: mockSuccess,
    error: mockError,
  }),
}))

const renderComponent = () =>
  render(TenantListContainer, {
    global: {
      plugins: [vuetify],
      stubs: {
        RouterLink: {
          props: ['to'],
          template: '<a :href="to"><slot /></a>',
        },
      },
    },
  })

describe('TenantListContainer.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    currentAuthStore = createMockAuthStore()
    mockTenantRequestStore()
    mockTenantStore()
  })

  describe('initialization', () => {
    it('fetches tenants on mount', async () => {
      const user = makeUser({
        ssoUser: makeSsoUser({
          ssoUserId: toSsoUserId('user.ssoUser.ssoUserId'),
        }),
      })
      currentAuthStore = createMockAuthStore({ user })

      renderComponent()

      await waitFor(() => {
        expect(mockTenantStoreFetchTenants).toHaveBeenCalledWith(
          'user.ssoUser.ssoUserId',
        )
      })
    })

    it('fetches pending tenant requests on mount', async () => {
      const user = makeUser({
        ssoUser: makeSsoUser({
          ssoUserId: toSsoUserId('user.ssoUser.ssoUserId'),
        }),
      })
      currentAuthStore = createMockAuthStore({ user })

      renderComponent()

      await waitFor(() => {
        expect(
          mockTenantRequestStoreFetchPendingTenantRequests,
        ).toHaveBeenCalledWith('user.ssoUser.ssoUserId')
      })
    })

    it('shows an error when fetching tenants fails', async () => {
      mockTenantStoreFetchError(new Error('message'))

      renderComponent()

      await waitFor(() => {
        expect(mockError).toHaveBeenCalledWith('Failed to load tenants')
      })
    })

    it('shows an error when fetching pending requests fails', async () => {
      mockTenantRequestStoreError(new Error('message'))

      renderComponent()

      await waitFor(() => {
        expect(mockError).toHaveBeenCalledWith(
          'Failed to load pending tenant requests',
        )
      })
    })

    it('shows existing tenants', async () => {
      mockTenantStore([makeTenant({ name: 'tenantName' })])

      renderComponent()

      expect(await screen.findByText('tenantName')).toBeVisible()
    })

    it('shows pending tenant requests', async () => {
      mockTenantRequestStore([makeTenantRequest({ name: 'tenantRequestName' })])

      renderComponent()

      expect(await screen.findByText('tenantRequestName')).toBeVisible()
    })
  })

  describe('tenant request dialog', () => {
    it('opens the dialog when requested', async () => {
      const user = userEvent.setup()

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Request a tenant' }),
      )

      expect(screen.getByRole('dialog')).toBeVisible()
      expect(screen.getByText('Request new tenant')).toBeVisible()
    })

    it('closes the dialog when Cancel is clicked', async () => {
      const user = userEvent.setup()

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Request a tenant' }),
      )

      expect(screen.getByRole('dialog')).toBeVisible()

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      await waitFor(() => {
        expect(screen.getByText('Request new tenant')).not.toBeVisible()
      })
    })

    it('does not submit an invalid request', async () => {
      const user = userEvent.setup()

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Request a tenant' }),
      )
      await user.click(
        screen.getByRole('button', { name: 'Create tenant request' }),
      )

      expect(mockTenantRequestStoreCreateTenantRequest).not.toHaveBeenCalled()
    })

    it('submits a tenant request and closes the dialog', async () => {
      const user = userEvent.setup()
      const testUser = makeUser()
      currentAuthStore = createMockAuthStore({ user: testUser })

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Request a tenant' }),
      )

      await user.type(
        screen.getByRole('textbox', { name: /Name of tenant/i }),
        'New Tenant',
      )
      await user.click(
        screen.getByRole('combobox', { name: /Ministry\/organization/i }),
      )
      await user.click(screen.getByRole('option', { name: MINISTRIES[0] }))
      await user.type(
        screen.getByRole('textbox', { name: /Description of tenant/i }),
        'Test tenant description',
      )

      await user.click(
        screen.getByRole('button', { name: 'Create tenant request' }),
      )

      await waitFor(() => {
        expect(mockTenantRequestStoreCreateTenantRequest).toHaveBeenCalledWith(
          {
            description: 'Test tenant description',
            ministryName: MINISTRIES[0],
            name: 'New Tenant',
          },
          testUser,
        )
      })

      expect(mockSuccess).toHaveBeenCalledWith('Tenant request submitted')

      await waitFor(() => {
        expect(screen.getByText('Request new tenant')).not.toBeVisible()
      })
    })

    it('shows a duplicate-name validation error', async () => {
      const user = userEvent.setup()
      mockTenantRequestStoreError(new DuplicateEntityError('oops'))

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Request a tenant' }),
      )

      await user.type(
        screen.getByRole('textbox', { name: /Name of tenant/i }),
        'Duplicate Tenant',
      )
      await user.click(
        screen.getByRole('combobox', { name: /Ministry\/organization/i }),
      )
      await user.click(screen.getByRole('option', { name: MINISTRIES[0] }))
      await user.type(
        screen.getByRole('textbox', { name: /Description of tenant/i }),
        'Test tenant description',
      )

      await user.click(
        screen.getByRole('button', { name: 'Create tenant request' }),
      )

      expect(
        await screen.findByText(
          'Name must be unique for this ministry/organization',
        ),
      ).toBeVisible()
    })

    it('clears the duplicate-name error when the name changes', async () => {
      const user = userEvent.setup()
      mockTenantRequestStoreError(new DuplicateEntityError('oops'))

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Request a tenant' }),
      )

      const nameInput = screen.getByRole('textbox', {
        name: /Name of tenant/i,
      })

      await user.type(nameInput, 'Duplicate Tenant')
      await user.click(
        screen.getByRole('combobox', { name: /Ministry\/organization/i }),
      )
      await user.click(screen.getByRole('option', { name: MINISTRIES[0] }))
      await user.type(
        screen.getByRole('textbox', { name: /Description of tenant/i }),
        'Test tenant description',
      )

      await user.click(
        screen.getByRole('button', { name: 'Create tenant request' }),
      )

      expect(
        await screen.findByText(
          'Name must be unique for this ministry/organization',
        ),
      ).toBeVisible()

      await user.clear(nameInput)
      await user.type(nameInput, 'Unique Tenant')

      await waitFor(() => {
        expect(
          screen.queryByText(
            'Name must be unique for this ministry/organization',
          ),
        ).not.toBeInTheDocument()
      })
    })

    it('shows the API message for a DomainError', async () => {
      const user = userEvent.setup()
      mockTenantRequestStoreError(new DomainError('message', 'userMessage'))

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Request a tenant' }),
      )

      await user.type(
        screen.getByRole('textbox', { name: /Name of tenant/i }),
        'New Tenant',
      )
      await user.click(
        screen.getByRole('combobox', { name: /Ministry\/organization/i }),
      )
      await user.click(screen.getByRole('option', { name: MINISTRIES[0] }))
      await user.type(
        screen.getByRole('textbox', { name: /Description of tenant/i }),
        'Test tenant description',
      )

      await user.click(
        screen.getByRole('button', { name: 'Create tenant request' }),
      )

      await waitFor(() => {
        expect(mockError).toHaveBeenCalledWith('userMessage')
      })
    })

    it('shows a generic error when the API provides no user message', async () => {
      const user = userEvent.setup()
      mockTenantRequestStoreError(new DomainError('message'))

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Request a tenant' }),
      )

      await user.type(
        screen.getByRole('textbox', { name: /Name of tenant/i }),
        'New Tenant',
      )
      await user.click(
        screen.getByRole('combobox', { name: /Ministry\/organization/i }),
      )
      await user.click(screen.getByRole('option', { name: MINISTRIES[0] }))
      await user.type(
        screen.getByRole('textbox', { name: /Description of tenant/i }),
        'Test tenant description',
      )

      await user.click(
        screen.getByRole('button', { name: 'Create tenant request' }),
      )

      await waitFor(() => {
        expect(mockError).toHaveBeenCalledWith(
          'Failed to create the new tenant',
        )
      })
    })
  })
})
