import { render, screen, waitFor } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import {
  makeRoleServiceUser,
  makeRoleTenantOwner,
  makeRoleUserAdmin,
  makeService,
  makeTenant,
  makeUser,
} from '@/__tests__/__factories__'
import { createMockAuthStore } from '@/__tests__/__helpers__/useAuthStore.mock'

import TenantServiceContainer from '@/components/route/TenantServiceContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { toServiceId } from '@/models/service.model'
import { toTenantId } from '@/models/tenant.model'
import vuetify from '@/plugins/vuetify'
import { useServiceStore } from '@/stores/useServiceStore'
import { useTenantStore } from '@/stores/useTenantStore'

let currentAuthStore = createMockAuthStore()
vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: () => currentAuthStore,
}))

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

const renderComponent = (tenantId = 'tenantIdDefault') =>
  render(TenantServiceContainer, {
    global: { plugins: [vuetify] },
    props: { tenantId: toTenantId(tenantId) },
  })

describe('TenantServiceContainer.vue', () => {
  let serviceStore: ReturnType<typeof useServiceStore>
  let tenantStore: ReturnType<typeof useTenantStore>

  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    vi.clearAllMocks()

    setActivePinia(createPinia())

    currentAuthStore = createMockAuthStore()

    serviceStore = useServiceStore()
    serviceStore.fetchServices = vi.fn().mockResolvedValue(undefined)
    serviceStore.fetchTenantServices = vi.fn().mockResolvedValue(undefined)

    tenantStore = useTenantStore()
    tenantStore.tenants = [makeTenant({ id: toTenantId('tenantIdDefault') })]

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
    it('fetches services and tenant services on mount', async () => {
      tenantStore.tenants = [makeTenant({ id: toTenantId('tenantId') })]

      renderComponent('tenantId')

      await waitFor(() => {
        expect(serviceStore.fetchServices).toHaveBeenCalledOnce()
        expect(
          serviceStore.fetchTenantServices,
        ).toHaveBeenCalledExactlyOnceWith(toTenantId('tenantId'))
      })
    })

    it('does not display services until both fetches settle', async () => {
      let resolveServices!: () => void
      serviceStore.fetchServices = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveServices = resolve
          }),
      )

      renderComponent()

      expect(
        screen.queryByRole('heading', { name: 'Connected services' }),
      ).not.toBeInTheDocument()

      resolveServices()

      expect(
        await screen.findByRole('heading', { name: 'Connected services' }),
      ).toBeVisible()
    })

    it('shows an error when fetching services fails', async () => {
      serviceStore.fetchServices = vi.fn().mockRejectedValue(new Error())

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load services',
        )
      })
    })

    it('throws when the tenant cannot be found', async () => {
      tenantStore.tenants = []
      const errorHandler = vi.fn()

      render(TenantServiceContainer, {
        props: { tenantId: toTenantId('tenantId') },
        global: {
          config: { errorHandler },
          plugins: [vuetify],
        },
      })

      await waitFor(() => {
        expect(errorHandler).toHaveBeenCalledWith(
          expect.objectContaining({ message: 'Tenant tenantId not found' }),
          expect.anything(),
          expect.any(String),
        )
      })
    })

    it('shows an error when fetching tenant services fails', async () => {
      serviceStore.fetchTenantServices = vi.fn().mockRejectedValue(new Error())

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load tenant services',
        )
      })
    })

    it('shows both errors when both fetches fail', async () => {
      serviceStore.fetchServices = vi.fn().mockRejectedValue(new Error())
      serviceStore.fetchTenantServices = vi.fn().mockRejectedValue(new Error())
      tenantStore.tenants = [makeTenant({ id: toTenantId('tenantId') })]

      renderComponent('tenantId')

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load services',
        )
      })
      expect(notificationMock.error).toHaveBeenCalledWith(
        'Failed to load tenant services',
      )
      expect(serviceStore.fetchTenantServices).toHaveBeenCalledExactlyOnceWith(
        toTenantId('tenantId'),
      )
    })

    it('displays content even when both fetches fail', async () => {
      serviceStore.fetchServices = vi.fn().mockRejectedValue(new Error())
      serviceStore.fetchTenantServices = vi.fn().mockRejectedValue(new Error())

      renderComponent()

      expect(
        await screen.findByRole('heading', { name: 'Connected services' }),
      ).toBeVisible()
    })
  })

  describe('services', () => {
    it('displays available services', async () => {
      serviceStore.services = [
        makeService({ displayName: 'Alpha Service' }),
        makeService({ displayName: 'Mike Service' }),
        makeService({ displayName: 'Zulu Service' }),
      ]

      renderComponent()

      expect(await screen.findByText('Alpha Service')).toBeVisible()
      expect(screen.getByText('Mike Service')).toBeVisible()
      expect(screen.getByText('Zulu Service')).toBeVisible()
    })

    it('displays tenant services sorted alphabetically', async () => {
      serviceStore.tenantServices = [
        makeService({ displayName: 'Zulu Service' }),
        makeService({ displayName: 'Alpha Service' }),
        makeService({ displayName: 'Mike Service' }),
      ]

      renderComponent()

      const serviceAlpha = await screen.findByText('Alpha Service')
      const serviceMike = await screen.findByText('Mike Service')
      const serviceZulu = screen.getByText('Zulu Service')
      expect(
        serviceAlpha.compareDocumentPosition(serviceMike) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(
        serviceMike.compareDocumentPosition(serviceZulu) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    })
  })

  describe('adding services', () => {
    it('does not allow non-owners to add services', async () => {
      const currentUser = makeUser({
        roles: [makeRoleServiceUser(), makeRoleUserAdmin()],
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      serviceStore.services = [makeService({ displayName: 'displayName' })]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent('tenantId')

      expect(await screen.findByText('displayName')).toBeVisible()
      expect(
        screen.queryByRole('button', { name: 'Add' }),
      ).not.toBeInTheDocument()
    })

    it('adds a service to the tenant when clicked', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      const service = makeService({ id: toServiceId('serviceId') })
      serviceStore.services = [service]
      serviceStore.addServiceToTenant = vi.fn().mockResolvedValue(undefined)
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent('tenantId')
      await user.click(await screen.findByRole('button', { name: 'Add' }))

      expect(serviceStore.addServiceToTenant).toHaveBeenCalledExactlyOnceWith(
        toTenantId('tenantId'),
        toServiceId('serviceId'),
      )
    })

    it('shows an error when adding a service fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      serviceStore.services = [makeService()]
      serviceStore.addServiceToTenant = vi.fn().mockRejectedValue(new Error())
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent('tenantId')
      await user.click(await screen.findByRole('button', { name: 'Add' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to add service to tenant',
        )
      })
    })
  })
})
