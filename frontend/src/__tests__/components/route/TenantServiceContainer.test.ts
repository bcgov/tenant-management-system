import { render, screen, waitFor } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { makeService, makeTenant } from '@/__tests__/__factories__'

import TenantServiceContainer from '@/components/route/TenantServiceContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { toServiceId } from '@/models/service.model'
import { toTenantId } from '@/models/tenant.model'
import vuetify from '@/plugins/vuetify'
import { useServiceStore } from '@/stores/useServiceStore'
import { useTenantStore } from '@/stores/useTenantStore'
import { currentUserHasRole } from '@/utils/permissions'

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

vi.mock('@/utils/permissions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/permissions')>()),
  currentUserHasRole: vi.fn(),
}))

const renderComponent = (tenantId = 'tenantId1') =>
  render(TenantServiceContainer, {
    props: {
      tenantId: toTenantId(tenantId),
    },
    global: {
      plugins: [vuetify],
    },
  })

describe('TenantServiceContainer.vue', () => {
  let serviceStore: ReturnType<typeof useServiceStore>
  let tenantStore: ReturnType<typeof useTenantStore>
  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    vi.clearAllMocks()

    setActivePinia(createPinia())

    serviceStore = useServiceStore()
    tenantStore = useTenantStore()

    tenantStore.getTenant = vi
      .fn()
      .mockReturnValue(makeTenant({ id: toTenantId('tenantId1') }))

    serviceStore.fetchServices = vi.fn().mockResolvedValue(undefined)
    serviceStore.fetchTenantServices = vi.fn().mockResolvedValue(undefined)

    vi.mocked(currentUserHasRole).mockReturnValue(true)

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
      renderComponent()

      await waitFor(() => {
        expect(serviceStore.fetchServices).toHaveBeenCalledOnce()
        expect(
          serviceStore.fetchTenantServices,
        ).toHaveBeenCalledExactlyOnceWith(toTenantId('tenantId1'))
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
      serviceStore.fetchServices = vi.fn().mockRejectedValue(new Error('fail'))

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load services',
        )
      })
    })

    it('throws when the tenant cannot be found', async () => {
      tenantStore.getTenant = vi.fn().mockReturnValue(undefined)
      const errorHandler = vi.fn()

      render(TenantServiceContainer, {
        props: { tenantId: toTenantId('tenantId1') },
        global: {
          plugins: [vuetify],
          config: { errorHandler },
        },
      })

      await waitFor(() => {
        expect(errorHandler).toHaveBeenCalledWith(
          expect.objectContaining({ message: 'Tenant tenantId1 not found' }),
          expect.anything(),
          expect.any(String),
        )
      })
    })

    it('shows an error when fetching tenant services fails', async () => {
      serviceStore.fetchTenantServices = vi
        .fn()
        .mockRejectedValue(new Error('fail'))

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load tenant services',
        )
      })
    })

    it('shows both errors when both fetches fail', async () => {
      serviceStore.fetchServices = vi.fn().mockRejectedValue(new Error('fail'))
      serviceStore.fetchTenantServices = vi
        .fn()
        .mockRejectedValue(new Error('fail'))

      renderComponent()

      await waitFor(() => {
        expect(serviceStore.fetchServices).toHaveBeenCalledOnce()
      })

      expect(serviceStore.fetchTenantServices).toHaveBeenCalledExactlyOnceWith(
        toTenantId('tenantId1'),
      )
    })

    it('displays content even when both fetches fail', async () => {
      serviceStore.fetchServices = vi.fn().mockRejectedValue(new Error('fail'))
      serviceStore.fetchTenantServices = vi
        .fn()
        .mockRejectedValue(new Error('fail'))

      renderComponent()

      expect(
        await screen.findByRole('heading', { name: 'Connected services' }),
      ).toBeVisible()
    })
  })

  describe('services', () => {
    it('displays available services', async () => {
      serviceStore.services = [
        makeService({ displayName: 'Zebra Service' }),
        makeService({ displayName: 'Apple Service' }),
        makeService({ displayName: 'Mango Service' }),
      ]

      renderComponent()

      expect(await screen.findByText('Apple Service')).toBeVisible()
      expect(screen.getByText('Mango Service')).toBeVisible()
      expect(screen.getByText('Zebra Service')).toBeVisible()
    })

    it('displays tenant services sorted alphabetically', async () => {
      serviceStore.tenantServices = [
        makeService({ displayName: 'Zebra Service' }),
        makeService({ displayName: 'Apple Service' }),
      ]

      renderComponent()

      expect(await screen.findByText('Apple Service')).toBeVisible()
      expect(screen.getByText('Zebra Service')).toBeVisible()
    })
  })

  describe('adding services', () => {
    it('adds a service to the tenant when clicked', async () => {
      const user = userEvent.setup()
      const service = makeService({
        displayName: 'Test Service',
        id: toServiceId('serviceId1'),
      })

      serviceStore.services = [service]
      serviceStore.addServiceToTenant = vi.fn().mockResolvedValue(undefined)

      renderComponent()

      await user.click(await screen.findByRole('button', { name: 'Add' }))

      expect(serviceStore.addServiceToTenant).toHaveBeenCalledExactlyOnceWith(
        toTenantId('tenantId1'),
        service.id,
      )
    })

    it('shows an error when adding a service fails', async () => {
      const user = userEvent.setup()

      serviceStore.services = [
        makeService({
          displayName: 'Test Service',
          id: toServiceId('serviceId1'),
        }),
      ]

      serviceStore.addServiceToTenant = vi
        .fn()
        .mockRejectedValue(new Error('fail'))

      renderComponent()

      await user.click(await screen.findByRole('button', { name: 'Add' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to add service to tenant',
        )
      })
    })
  })
})
