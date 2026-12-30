import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import {
  makeGroup,
  makeGroupService,
  makeGroupServiceRole,
  makeRoleTenantOwner,
  makeRoleUserAdmin,
  makeTenant,
  makeUser,
} from '@/__tests__/__factories__'
import { createMockAuthStore } from '@/__tests__/__helpers__/useAuthStore.mock'

import GroupHeaderContainer from '@/components/route/GroupHeaderContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { DomainError } from '@/errors/domain/DomainError'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import { ServerError } from '@/errors/domain/ServerError'
import { toGroupId } from '@/models/group.model'
import { toTenantId } from '@/models/tenant.model'
import vuetify from '@/plugins/vuetify'
import { useGroupStore } from '@/stores/useGroupStore'
import { useTenantStore } from '@/stores/useTenantStore'

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()

  return {
    ...actual,
    useRoute: () => ({ path: '/' }),
  }
})

let currentAuthStore = createMockAuthStore()
vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: () => currentAuthStore,
}))

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

const renderComponent = ({
  groupId = 'groupIdDefault',
  tenantId = 'tenantIdDefault',
} = {}) =>
  render(GroupHeaderContainer, {
    props: {
      groupId: toGroupId(groupId),
      tenantId: toTenantId(tenantId),
    },
    global: {
      plugins: [vuetify],
      stubs: {
        RouterView: {
          template: `
            <main aria-label="Group content">
              Routed group content
            </main>
          `,
        },
      },
    },
  })

describe('GroupHeaderContainer', () => {
  let groupStore: ReturnType<typeof useGroupStore>
  let tenantStore: ReturnType<typeof useTenantStore>

  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    setActivePinia(createPinia())

    currentAuthStore = createMockAuthStore()

    groupStore = useGroupStore()
    groupStore.groups = [makeGroup({ id: toGroupId('groupIdDefault') })]
    groupStore.fetchGroup = vi.fn().mockResolvedValue(undefined)
    groupStore.fetchGroupServices = vi.fn().mockResolvedValue(undefined)
    groupStore.updateGroupDetails = vi.fn().mockResolvedValue(undefined)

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
    it('fetches the group and group services on mount', () => {
      groupStore.groups = [makeGroup({ id: toGroupId('groupId') })]
      tenantStore.tenants = [makeTenant({ id: toTenantId('tenantId') })]

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })

      expect(groupStore.fetchGroup).toHaveBeenCalledWith('tenantId', 'groupId')
      expect(groupStore.fetchGroupServices).toHaveBeenCalledWith(
        'tenantId',
        'groupId',
      )
    })

    it('shows an error when loading the group fails', async () => {
      groupStore.fetchGroup = vi.fn().mockRejectedValue(new Error())

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load group',
        )
      })
    })

    it('shows an error when loading group services fails', async () => {
      groupStore.fetchGroupServices = vi.fn().mockRejectedValue(new Error())

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load group services',
        )
      })
    })

    it('throws when the group cannot be found', async () => {
      groupStore.groups = []
      const errorHandler = vi.fn()

      render(GroupHeaderContainer, {
        props: {
          groupId: toGroupId('groupId'),
          tenantId: toTenantId('tenantId'),
        },
        global: {
          config: { errorHandler },
          plugins: [vuetify],
          stubs: { RouterView: true },
        },
      })

      await waitFor(() => {
        expect(errorHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Group groupId not found',
          }),
          expect.anything(),
          expect.any(String),
        )
      })
    })

    it('throws when the tenant cannot be found', async () => {
      groupStore.groups = [makeGroup({ id: toGroupId('groupId') })]
      tenantStore.tenants = []
      const errorHandler = vi.fn()

      render(GroupHeaderContainer, {
        props: {
          groupId: toGroupId('groupId'),
          tenantId: toTenantId('tenantId'),
        },
        global: {
          config: { errorHandler },
          plugins: [vuetify],
          stubs: { RouterView: true },
        },
      })

      await waitFor(() => {
        expect(errorHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Tenant tenantId not found',
          }),
          expect.anything(),
          expect.any(String),
        )
      })
    })

    it('renders the group and tenant details', async () => {
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), name: 'groupName' }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), name: 'tenantName' }),
      ]

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })

      expect(await screen.findByText('groupName')).toBeInTheDocument()
      expect(screen.getByText('Tenant: tenantName')).toBeInTheDocument()
    })

    it('shows the computed role and service counts', async () => {
      const user = userEvent.setup()
      groupStore.groupServices = [
        makeGroupService({
          roles: [makeGroupServiceRole({ isEnabled: false })],
        }),
        makeGroupService({
          roles: [
            makeGroupServiceRole({ isEnabled: true }),
            makeGroupServiceRole({ isEnabled: false }),
            makeGroupServiceRole({ isEnabled: true }),
          ],
        }),
        makeGroupService({
          roles: [makeGroupServiceRole({ isEnabled: true })],
        }),
      ]

      renderComponent()
      await user.click(
        await screen.findByRole('button', { name: 'Expand group details' }),
      )

      expect(screen.getByText('Roles')).toBeInTheDocument()
      expect(screen.getByText('3')).toBeInTheDocument()
      expect(screen.getByText('Enabled services')).toBeInTheDocument()
      expect(screen.getByText('2')).toBeInTheDocument()
    })
  })

  describe('edit dialog', () => {
    it('starts closed', async () => {
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ tenantId: 'tenantId' })
      await screen.findByRole('button', { name: 'Edit group details' })

      expect(
        screen.queryByRole('heading', { name: 'Edit group details' }),
      ).not.toBeInTheDocument()
    })

    it('opens and closes the dialog', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ tenantId: 'tenantId' })
      await user.click(
        await screen.findByRole('button', { name: 'Edit group details' }),
      )

      expect(
        screen.getByRole('heading', { name: 'Edit group details' }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      await waitFor(() => {
        expect(
          screen.queryByRole('heading', { name: 'Edit group details' }),
        ).not.toBeInTheDocument()
      })
    })

    it('allows user admins to edit group details', async () => {
      const currentUser = makeUser({ roles: [makeRoleUserAdmin()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ tenantId: 'tenantId' })

      expect(
        await screen.findByRole('button', { name: 'Edit group details' }),
      ).toBeInTheDocument()
    })

    it('prefills the form with the current group details', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({
          id: toGroupId('groupId'),
          description: 'groupDescription',
          name: 'groupName',
        }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(
        await screen.findByRole('button', { name: 'Edit group details' }),
      )

      expect(screen.getByRole('textbox', { name: /^Group name/ })).toHaveValue(
        'groupName',
      )
      expect(
        screen.getByRole('textbox', { name: /^Group description/ }),
      ).toHaveValue('groupDescription')
    })

    it('updates the group details when submitted', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({
          id: toGroupId('groupId'),
          description: 'groupDescription',
          name: 'groupName',
        }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(
        await screen.findByRole('button', { name: 'Edit group details' }),
      )
      await user.clear(screen.getByRole('textbox', { name: /^Group name/ }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'groupNameNew',
      )
      await user.clear(
        screen.getByRole('textbox', { name: /^Group description/ }),
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'groupDescriptionNew',
      )
      await user.click(screen.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => {
        expect(groupStore.updateGroupDetails).toHaveBeenCalledWith(
          'tenantId',
          'groupId',
          { description: 'groupDescriptionNew', name: 'groupNameNew' },
        )
      })
    })

    it('trims details before submitting', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({
          id: toGroupId('groupId'),
          description: 'groupDescription',
          name: 'groupName',
        }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(
        await screen.findByRole('button', { name: 'Edit group details' }),
      )
      await user.clear(screen.getByRole('textbox', { name: /^Group name/ }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        '  groupNameNew  ',
      )
      await user.clear(
        screen.getByRole('textbox', { name: /^Group description/ }),
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        '  groupDescriptionNew  ',
      )
      await user.click(screen.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => {
        expect(groupStore.updateGroupDetails).toHaveBeenCalledWith(
          'tenantId',
          'groupId',
          { description: 'groupDescriptionNew', name: 'groupNameNew' },
        )
      })
    })

    it('closes the dialog after a successful update', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ tenantId: 'tenantId' })
      await user.click(
        await screen.findByRole('button', { name: 'Edit group details' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => {
        expect(
          screen.queryByRole('heading', { name: 'Edit group details' }),
        ).not.toBeInTheDocument()
      })
      expect(notificationMock.error).not.toHaveBeenCalled()
      expect(notificationMock.success).not.toHaveBeenCalled()
    })

    describe('when the update fails', () => {
      it('shows a duplicate-name error and keeps the dialog open', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.updateGroupDetails = vi
          .fn()
          .mockRejectedValue(new DuplicateEntityError())
        tenantStore.tenants = [
          makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
        ]

        renderComponent({ tenantId: 'tenantId' })
        await user.click(
          await screen.findByRole('button', { name: 'Edit group details' }),
        )
        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        expect(
          await screen.findByText(
            'This name is already in use. Please choose a unique group name.',
          ),
        ).toBeInTheDocument()
        expect(
          screen.getByRole('heading', { name: 'Edit group details' }),
        ).toBeInTheDocument()
        expect(notificationMock.error).not.toHaveBeenCalled()
        expect(notificationMock.success).not.toHaveBeenCalled()
      })

      it('clears the duplicate-name error when the name changes', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.groups = [
          makeGroup({ id: toGroupId('groupId'), name: 'groupName' }),
        ]
        groupStore.updateGroupDetails = vi
          .fn()
          .mockRejectedValue(new DuplicateEntityError())
        tenantStore.tenants = [
          makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
        ]

        renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
        await user.click(
          await screen.findByRole('button', { name: 'Edit group details' }),
        )
        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        expect(
          await screen.findByText(
            'This name is already in use. Please choose a unique group name.',
          ),
        ).toBeInTheDocument()

        await user.type(
          screen.getByRole('textbox', { name: /^Group name/ }),
          'groupNameNew',
        )

        await waitFor(() => {
          expect(
            screen.queryByText(
              'This name is already in use. Please choose a unique group name.',
            ),
          ).not.toBeInTheDocument()
        })
      })

      it('closes after a subsequent successful submit', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.groups = [
          makeGroup({ id: toGroupId('groupId'), name: 'groupName' }),
        ]
        groupStore.updateGroupDetails = vi
          .fn()
          .mockRejectedValueOnce(new DuplicateEntityError())
          .mockResolvedValueOnce(undefined)
        tenantStore.tenants = [
          makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
        ]

        renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
        await user.click(
          await screen.findByRole('button', { name: 'Edit group details' }),
        )
        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        expect(
          await screen.findByText(
            'This name is already in use. Please choose a unique group name.',
          ),
        ).toBeInTheDocument()

        await user.clear(screen.getByRole('textbox', { name: /^Group name/ }))
        await user.type(
          screen.getByRole('textbox', { name: /^Group name/ }),
          'groupNameNew',
        )

        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        await waitFor(() => {
          expect(
            screen.queryByRole('heading', { name: 'Edit group details' }),
          ).not.toBeInTheDocument()
        })

        expect(groupStore.updateGroupDetails).toHaveBeenCalledTimes(2)
        expect(groupStore.updateGroupDetails).toHaveBeenLastCalledWith(
          toTenantId('tenantId'),
          toGroupId('groupId'),
          expect.objectContaining({ name: 'groupNameNew' }),
        )
      })

      it('shows the user message from a DomainError', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.updateGroupDetails = vi
          .fn()
          .mockRejectedValue(new DomainError('message', 'userMessage'))
        tenantStore.tenants = [
          makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
        ]

        renderComponent({ tenantId: 'tenantId' })
        await user.click(
          await screen.findByRole('button', { name: 'Edit group details' }),
        )
        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        await waitFor(() => {
          expect(notificationMock.error).toHaveBeenCalledWith('userMessage')
        })

        expect(
          screen.getByRole('heading', { name: 'Edit group details' }),
        ).toBeInTheDocument()
      })

      it('shows the user message from a ServerError', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.updateGroupDetails = vi
          .fn()
          .mockRejectedValue(new ServerError('userMessage'))
        tenantStore.tenants = [
          makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
        ]

        renderComponent({ tenantId: 'tenantId' })
        await user.click(
          await screen.findByRole('button', { name: 'Edit group details' }),
        )
        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        await waitFor(() => {
          expect(notificationMock.error).toHaveBeenCalledWith('userMessage')
        })
      })

      it('uses the default message for a ServerError without a user message', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.updateGroupDetails = vi
          .fn()
          .mockRejectedValue(new ServerError())
        tenantStore.tenants = [
          makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
        ]

        renderComponent({ tenantId: 'tenantId' })
        await user.click(
          await screen.findByRole('button', { name: 'Edit group details' }),
        )
        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        await waitFor(() => {
          expect(notificationMock.error).toHaveBeenCalledWith(
            'Failed to update the group',
          )
        })
      })

      it('uses the default message for an unknown error and keeps the dialog open', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.updateGroupDetails = vi.fn().mockRejectedValue(new Error())
        tenantStore.tenants = [
          makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
        ]

        renderComponent({ tenantId: 'tenantId' })
        await user.click(
          await screen.findByRole('button', { name: 'Edit group details' }),
        )
        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        await waitFor(() => {
          expect(notificationMock.error).toHaveBeenCalledWith(
            'Failed to update the group',
          )
        })
        expect(
          screen.getByRole('heading', { name: 'Edit group details' }),
        ).toBeInTheDocument()
        expect(notificationMock.success).not.toHaveBeenCalled()
      })

      it('uses the default message when a non-Error value is thrown', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.updateGroupDetails = vi.fn().mockRejectedValue('nope')
        tenantStore.tenants = [
          makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
        ]

        renderComponent({ tenantId: 'tenantId' })
        await user.click(
          await screen.findByRole('button', { name: 'Edit group details' }),
        )
        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        await waitFor(() => {
          expect(notificationMock.error).toHaveBeenCalledWith(
            'Failed to update the group',
          )
        })
      })
    })
  })
})
