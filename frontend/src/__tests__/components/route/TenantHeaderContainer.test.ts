import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { makeGroup, makeTenant } from '@/__tests__/__factories__'

import TenantHeaderContainer from '@/components/route/TenantHeaderContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { toGroupId } from '@/models/group.model'
import { toTenantId } from '@/models/tenant.model'
import vuetify from '@/plugins/vuetify'
import { useGroupStore } from '@/stores/useGroupStore'
import { useTenantStore } from '@/stores/useTenantStore'

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

const renderComponent = async ({
  groupId,
  tenantId = 'tenantIdDefault',
}: {
  groupId?: string
  tenantId?: string
} = {}) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/tenants/:tenantId',
        component: { template: '<div>Tenant route content</div>' },
      },
      {
        path: '/tenants/:tenantId/group/:groupId',
        component: { template: '<div>Group route content</div>' },
      },
    ],
  })

  const path = groupId
    ? `/tenants/${tenantId}/group/${groupId}`
    : `/tenants/${tenantId}`

  await router.push(path)
  await router.isReady()

  return render(TenantHeaderContainer, {
    props: {
      tenantId: toTenantId(tenantId),
    },
    global: {
      plugins: [router, vuetify],
    },
  })
}

describe('TenantHeaderContainer.vue', () => {
  let groupStore: ReturnType<typeof useGroupStore>
  let tenantStore: ReturnType<typeof useTenantStore>
  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())

    groupStore = useGroupStore()
    groupStore.groups = []
    groupStore.fetchGroups = vi.fn().mockResolvedValue(undefined)

    tenantStore = useTenantStore()
    tenantStore.tenants = [makeTenant({ id: toTenantId('tenantIdDefault') })]
    tenantStore.fetchTenant = vi.fn().mockResolvedValue(undefined)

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
    it('fetches groups and tenant on mount', async () => {
      tenantStore.tenants = [makeTenant({ id: toTenantId('tenantId') })]

      await renderComponent({ tenantId: 'tenantId' })

      expect(groupStore.fetchGroups).toHaveBeenCalledExactlyOnceWith(
        toTenantId('tenantId'),
      )
      expect(tenantStore.fetchTenant).toHaveBeenCalledExactlyOnceWith(
        toTenantId('tenantId'),
      )
    })

    it('does not display the tenant until both fetches settle', async () => {
      let resolveGroups!: () => void

      groupStore.fetchGroups = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveGroups = resolve
          }),
      )

      await renderComponent()

      expect(
        screen.queryByRole('button', { name: 'Expand tenant details' }),
      ).not.toBeInTheDocument()

      resolveGroups()

      expect(
        await screen.findByRole('button', {
          name: 'Expand tenant details',
        }),
      ).toBeVisible()
    })

    it('shows an error when loading groups fails', async () => {
      groupStore.fetchGroups = vi.fn().mockRejectedValue(new Error())

      await renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load groups',
        )
      })
    })

    it('shows an error when loading tenant fails', async () => {
      tenantStore.fetchTenant = vi.fn().mockRejectedValue(new Error())

      await renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load tenant',
        )
      })
    })

    it('displays the tenant when both fetches fail', async () => {
      groupStore.fetchGroups = vi.fn().mockRejectedValue(new Error())
      tenantStore.fetchTenant = vi.fn().mockRejectedValue(new Error())

      await renderComponent()

      expect(
        await screen.findByRole('button', {
          name: 'Expand tenant details',
        }),
      ).toBeVisible()
    })
  })

  describe('tenant header', () => {
    it('displays the tenant when there is no groupId', async () => {
      await renderComponent()

      expect(
        await screen.findByRole('button', {
          name: 'Expand tenant details',
        }),
      ).toBeVisible()
    })

    it('does not display the tenant header when groupId exists', async () => {
      await renderComponent({
        groupId: 'groupId',
      })

      await screen.findByText('Group route content')

      expect(
        screen.queryByRole('button', {
          name: 'Expand tenant details',
        }),
      ).not.toBeInTheDocument()
    })

    it('displays the tenant details and group count', async () => {
      const user = userEvent.setup()

      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId1') }),
        makeGroup({ id: toGroupId('groupId2') }),
      ]

      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          name: 'Test Tenant',
          ministryName: 'Test Ministry',
        }),
      ]

      await renderComponent({ tenantId: 'tenantId' })

      expect(await screen.findByText('Test Tenant')).toBeVisible()
      expect(screen.getByText('Test Ministry')).toBeVisible()

      await user.click(
        screen.getByRole('button', { name: 'Expand tenant details' }),
      )

      expect(screen.getByText('Groups')).toBeVisible()
      expect(screen.getByText('2')).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Collapse tenant details' }),
      ).toBeVisible()
    })

    it('collapses tenant details when clicked again', async () => {
      const user = userEvent.setup()

      await renderComponent()

      await user.click(
        await screen.findByRole('button', {
          name: 'Expand tenant details',
        }),
      )

      expect(screen.getByText('Groups')).toBeVisible()

      await user.click(
        screen.getByRole('button', { name: 'Collapse tenant details' }),
      )

      expect(screen.queryByText('Groups')).not.toBeInTheDocument()
    })
  })

  describe('nested routes', () => {
    it('renders the tenant route content', async () => {
      await renderComponent()

      expect(await screen.findByText('Tenant route content')).toBeVisible()
    })

    it('renders the group route content', async () => {
      await renderComponent({
        groupId: 'groupId',
      })

      expect(await screen.findByText('Group route content')).toBeVisible()
    })
  })
})
