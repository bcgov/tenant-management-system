import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createVuetify } from 'vuetify'

import {
  makeGroup,
  makeGroupService,
  makeGroupServiceRole,
  makeRoleTenantOwner,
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
import { toGroupServiceId } from '@/models/groupservice.model'
import { toGroupServiceRoleId } from '@/models/groupservicerole.model'
import { toTenantId } from '@/models/tenant.model'
import { useGroupStore } from '@/stores/useGroupStore'
import { useTenantStore } from '@/stores/useTenantStore'

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()

  return {
    ...actual,
    useRoute: () => ({ path: '/' }),
  }
})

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
    groupStore.groups = [
      makeGroup({
        id: toGroupId('groupIdDefault'),
        description: 'groupDescriptionDefault',
        name: 'groupNameDefault',
      }),
    ]
    groupStore.fetchGroup = vi.fn().mockResolvedValue(undefined)
    groupStore.fetchGroupServices = vi.fn().mockResolvedValue(undefined)
    groupStore.updateGroupDetails = vi.fn().mockResolvedValue(undefined)

    tenantStore = useTenantStore()
    tenantStore.tenants = [
      makeTenant({
        id: toTenantId('tenantIdDefault'),
        name: 'tenantNameDefault',
      }),
    ]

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

  it('renders the group and tenant details', async () => {
    groupStore.groups = [
      makeGroup({ id: toGroupId('groupId'), name: 'My Group' }),
    ]
    tenantStore.tenants = [
      makeTenant({ id: toTenantId('tenantId'), name: 'My Tenant' }),
    ]

    renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })

    expect(await screen.findByText('My Group')).toBeInTheDocument()
    expect(screen.getByText('Tenant: My Tenant')).toBeInTheDocument()
  })

  it('shows the computed role and service counts', async () => {
    const user = userEvent.setup()
    groupStore.groupServices = [
      makeGroupService({
        id: toGroupServiceId('groupServiceId1'),
        roles: [
          makeGroupServiceRole({
            id: toGroupServiceRoleId('roleId1'),
            isEnabled: false,
            name: 'roleName1',
          }),
        ],
      }),
      makeGroupService({
        id: toGroupServiceId('groupServiceId2'),
        roles: [
          makeGroupServiceRole({
            id: toGroupServiceRoleId('roleId2'),
            isEnabled: true,
            name: 'roleName2',
          }),
          makeGroupServiceRole({
            id: toGroupServiceRoleId('roleId3'),
            isEnabled: false,
            name: 'roleName3',
          }),
          makeGroupServiceRole({
            id: toGroupServiceRoleId('roleId4'),
            isEnabled: true,
            name: 'roleName4',
          }),
        ],
      }),
      makeGroupService({
        id: toGroupServiceId('groupServiceId3'),
        roles: [
          makeGroupServiceRole({
            id: toGroupServiceRoleId('roleId5'),
            isEnabled: true,
            name: 'roleName5',
          }),
        ],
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

    it('prefills the form with the current group details', async () => {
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

      expect(screen.getByRole('textbox', { name: /^Group name/ })).toHaveValue(
        'groupNameDefault',
      )
      expect(
        screen.getByRole('textbox', { name: /^Group description/ }),
      ).toHaveValue('groupDescriptionDefault')
    })

    it('updates the group details when submitted', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({
          id: toGroupId('groupId'),
          description: 'Old description',
          name: 'Old name',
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
        'Updated name',
      )
      await user.clear(
        screen.getByRole('textbox', { name: /^Group description/ }),
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        'Updated description',
      )
      await user.click(screen.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => {
        expect(groupStore.updateGroupDetails).toHaveBeenCalledWith(
          'tenantId',
          'groupId',
          { description: 'Updated description', name: 'Updated name' },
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
          description: 'Old description',
          name: 'Old name',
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
        '  Updated name  ',
      )
      await user.clear(
        screen.getByRole('textbox', { name: /^Group description/ }),
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Group description/ }),
        '  Updated description  ',
      )
      await user.click(screen.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => {
        expect(groupStore.updateGroupDetails).toHaveBeenCalledWith(
          'tenantId',
          'groupId',
          { description: 'Updated description', name: 'Updated name' },
        )
      })
    })

    it('closes the dialog after a successful update', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({
          id: toGroupId('groupId'),
          description: 'Old description',
          name: 'Old name',
        }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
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

      it('closes after a subsequent successful submit', async () => {
        const user = userEvent.setup()
        const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
        currentAuthStore = createMockAuthStore({ user: currentUser })
        groupStore.updateGroupDetails = vi
          .fn()
          .mockRejectedValueOnce(new DuplicateEntityError())
          .mockResolvedValueOnce(undefined)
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

        await user.clear(screen.getByRole('textbox', { name: /^Group name/ }))
        await user.type(
          screen.getByRole('textbox', { name: /^Group name/ }),
          'Unique group name',
        )

        await user.click(screen.getByRole('button', { name: 'Save changes' }))

        await waitFor(() => {
          expect(
            screen.queryByRole('heading', { name: 'Edit group details' }),
          ).not.toBeInTheDocument()
        })

        expect(groupStore.updateGroupDetails).toHaveBeenCalledTimes(2)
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
        groupStore.updateGroupDetails = vi
          .fn()
          .mockRejectedValue(new Error('unexpected'))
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
