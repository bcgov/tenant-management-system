import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createVuetify } from 'vuetify'

import {
  makeGroup,
  makeRoleTenantOwner,
  makeTenant,
  makeUser,
} from '@/__tests__/__factories__'
import { createMockAuthStore } from '@/__tests__/__helpers__/useAuthStore.mock'

import GroupListContainer from '@/components/route/GroupListContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { DomainError } from '@/errors/domain/DomainError'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import { ServerError } from '@/errors/domain/ServerError'
import { toGroupId } from '@/models/group.model'
import { toTenantId } from '@/models/tenant.model'
import { toUserId } from '@/models/user.model'
import { useGroupStore } from '@/stores/useGroupStore'
import { useTenantStore } from '@/stores/useTenantStore'

const vuetify = createVuetify({
  defaults: {
    VDialog: {
      attach: true,
    },
  },
})

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

let currentAuthStore = createMockAuthStore()
vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: () => currentAuthStore,
}))

const renderComponent = ({ tenantId = 'tenantIdDefault' } = {}) =>
  render(GroupListContainer, {
    props: {
      tenantId: toTenantId(tenantId),
    },
    global: {
      plugins: [vuetify],
      stubs: {
        RouterLink: {
          template: '<a><slot /></a>',
        },
      },
    },
  })

describe('GroupListContainer', () => {
  let groupStore: ReturnType<typeof useGroupStore>
  let tenantStore: ReturnType<typeof useTenantStore>
  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    setActivePinia(createPinia())

    currentAuthStore = createMockAuthStore({ user: makeUser() })

    groupStore = useGroupStore()
    groupStore.groups = []
    groupStore.addGroup = vi.fn()
    groupStore.addGroupUser = vi.fn()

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

  it('throws an error when the tenant is not found', () => {
    tenantStore.getTenant = vi.fn().mockReturnValue(undefined)

    expect(() => renderComponent()).toThrow('Tenant tenantIdDefault not found')
  })

  describe('create button', () => {
    it('shows when the user is a tenant owner and no groups exist', () => {
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ tenantId: 'tenantId' })

      expect(
        screen.getByRole('button', { name: 'Create a group' }),
      ).toBeInTheDocument()
    })

    it('shows when the user is a tenant owner and groups exist', () => {
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.groups = [makeGroup({ name: 'My Group' })]

      renderComponent({ tenantId: 'tenantId' })

      expect(
        screen.getByRole('button', { name: 'Create a group' }),
      ).toBeInTheDocument()
    })

    it('hides when the user is not an admin and no groups exist', () => {
      const currentUser = makeUser()
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ tenantId: 'tenantId' })

      expect(
        screen.queryByRole('button', { name: 'Create a group' }),
      ).not.toBeInTheDocument()
    })

    it('hides when the user is not an admin and groups exist', () => {
      const currentUser = makeUser()
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.groups = [makeGroup({ name: 'My Group' })]

      renderComponent({ tenantId: 'tenantId' })

      expect(
        screen.queryByRole('button', { name: 'Create a group' }),
      ).not.toBeInTheDocument()
    })
  })

  describe('group list', () => {
    it('renders the empty state when no groups exist', () => {
      renderComponent()

      expect(
        screen.getByRole('heading', { name: 'No groups yet' }),
      ).toBeInTheDocument()
      expect(
        screen.getByText('No groups have been created for this tenant yet.', {
          exact: false,
        }),
      ).toBeInTheDocument()
    })

    it('renders groups when they exist', () => {
      groupStore.groups = [makeGroup({ name: 'My Group' })]

      renderComponent()

      expect(
        screen.getByRole('heading', { name: 'Groups' }),
      ).toBeInTheDocument()
      expect(screen.getByText('My Group')).toBeInTheDocument()
      expect(
        screen.queryByRole('heading', { name: 'No groups yet' }),
      ).not.toBeInTheDocument()
    })
  })

  describe('dialog', () => {
    it('opens and closes the create dialog', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ tenantId: 'tenantId' })

      expect(
        screen.queryByRole('heading', { name: 'Create a group' }),
      ).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Create a group' }))

      expect(
        screen.getByRole('heading', { name: 'Create a group' }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      await waitFor(() => {
        expect(
          screen.queryByRole('heading', { name: 'Create a group' }),
        ).not.toBeInTheDocument()
      })
    })
  })

  describe('group creation', () => {
    it('creates a group without adding the current user', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi.fn().mockResolvedValue(makeGroup())
      groupStore.addGroupUser = vi.fn()

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))

      expect(
        screen.getByRole('heading', { name: 'Create a group' }),
      ).toBeInTheDocument()

      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(groupStore.addGroup).toHaveBeenCalledWith(
          'tenantId',
          'Group name',
          'Group description',
        )
      })
      expect(groupStore.addGroupUser).not.toHaveBeenCalled()
      expect(notificationMock.success).not.toHaveBeenCalled()
    })

    it('trims details before creating the group', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi.fn().mockResolvedValue(makeGroup())

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        ' Group name ',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        ' Group description ',
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(groupStore.addGroup).toHaveBeenCalledWith(
          'tenantId',
          'Group name',
          'Group description',
        )
      })
    })

    it('shows a duplicate-name error and clears it when the name changes', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi
        .fn()
        .mockRejectedValue(new DuplicateEntityError())

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Duplicate name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      expect(
        await screen.findByText(
          'This name is already in use. Please choose a unique group name.',
        ),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('heading', { name: 'Create a group' }),
      ).toBeInTheDocument()

      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        ' changed',
      )

      await waitFor(() => {
        expect(
          screen.queryByText(
            'This name is already in use. Please choose a unique group name.',
          ),
        ).not.toBeInTheDocument()
      })
    })

    it('shows the user message from a DomainError', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi
        .fn()
        .mockRejectedValue(new DomainError('message', 'userMessage'))

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith('userMessage')
      })
    })

    it('shows the default message for a DomainError without a user message', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi
        .fn()
        .mockRejectedValue(new DomainError('message'))

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to create the new group',
        )
      })
    })

    it('shows the user message from a ServerError', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi
        .fn()
        .mockRejectedValue(new ServerError('userMessage'))

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith('userMessage')
      })
    })

    it('shows the default message for a ServerError without a user message', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi.fn().mockRejectedValue(new ServerError())

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to create the new group',
        )
      })
    })

    it('shows the default message when group creation fails unexpectedly', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi.fn().mockRejectedValue(new Error('unexpected'))

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to create the new group',
        )
      })
    })

    it('adds the current user when requested', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId'),
        roles: [makeRoleTenantOwner()],
      })
      const group = makeGroup({ id: toGroupId('groupId') })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi.fn().mockResolvedValue(group)
      groupStore.addGroupUser = vi.fn().mockResolvedValue(undefined)

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(
        screen.getByRole('checkbox', {
          name: 'Add me as a user to this group',
        }),
      )

      expect(
        screen.getByRole('checkbox', {
          name: 'Add me as a user to this group',
        }),
      ).toBeChecked()

      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(groupStore.addGroupUser).toHaveBeenCalledWith(
          'tenantId',
          group.id,
          currentUser,
        )
      })
      expect(notificationMock.success).toHaveBeenCalledWith('Member added')
    })

    it('shows the user message when adding the current user fails with a DomainError', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi.fn().mockResolvedValue(makeGroup())
      groupStore.addGroupUser = vi
        .fn()
        .mockRejectedValue(new DomainError('message', 'userMessage'))

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(
        screen.getByRole('checkbox', {
          name: 'Add me as a user to this group',
        }),
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith('userMessage')
      })
    })

    it('shows the default message when adding the current user fails without a user message', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.addGroup = vi.fn().mockResolvedValue(makeGroup())
      groupStore.addGroupUser = vi
        .fn()
        .mockRejectedValue(new DomainError('message'))

      renderComponent({ tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Create a group' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'Group name',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Group description',
      )
      await user.click(
        screen.getByRole('checkbox', {
          name: 'Add me as a user to this group',
        }),
      )
      await user.click(screen.getByRole('button', { name: 'Create group' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to add the member to the new group',
        )
      })
    })
  })
})
