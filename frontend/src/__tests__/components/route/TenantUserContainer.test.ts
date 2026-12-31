import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, within } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import {
  makeGroup,
  makeRoleServiceUser,
  makeRoleTenantOwner,
  makeRoleUserAdmin,
  makeSsoUser,
  makeTenant,
  makeUser,
  makeUserIdir,
} from '@/__tests__/__factories__'
import { createMockAuthStore } from '@/__tests__/__helpers__/useAuthStore.mock'

import TenantUserContainer from '@/components/route/TenantUserContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import { toGroupId } from '@/models/group.model'
import { toTenantId } from '@/models/tenant.model'
import { toUserId } from '@/models/user.model'
import vuetify from '@/plugins/vuetify'
import { useGroupStore } from '@/stores/useGroupStore'
import { useRoleStore } from '@/stores/useRoleStore'
import { useTenantStore } from '@/stores/useTenantStore'
import { useUserSearchStore } from '@/stores/useUserSearchStore'
import { IDIR_SEARCH_TYPE, ROLES } from '@/utils/constants'
import { toSsoUserId } from '@/models/ssouser.model'

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

let currentAuthStore = createMockAuthStore()
vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: () => currentAuthStore,
}))

const renderComponent = (tenantId = 'tenantIdDefault') => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/',
        component: { template: '<div />' },
      },
      {
        path: '/tenants/:tenantId/users/:userId',
        component: { template: '<div />' },
      },
    ],
  })

  const view = render(TenantUserContainer, {
    props: {
      tenantId: toTenantId(tenantId),
    },
    global: {
      plugins: [router, vuetify],
    },
  })

  return { ...view, router }
}

describe('TenantUserContainer.vue', () => {
  let groupStore: ReturnType<typeof useGroupStore>
  let roleStore: ReturnType<typeof useRoleStore>
  let tenantStore: ReturnType<typeof useTenantStore>
  let userSearchStore: ReturnType<typeof useUserSearchStore>

  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())

    currentAuthStore = createMockAuthStore()

    groupStore = useGroupStore()
    groupStore.groups = []
    groupStore.addGroupMember = vi.fn().mockResolvedValue(undefined)
    groupStore.fetchGroups = vi.fn().mockResolvedValue(undefined)

    roleStore = useRoleStore()
    roleStore.roles = [makeRoleServiceUser()]
    roleStore.fetchRoles = vi.fn().mockResolvedValue(undefined)

    tenantStore = useTenantStore()
    tenantStore.tenants = [makeTenant({ id: toTenantId('tenantIdDefault') })]
    tenantStore.addTenantUser = vi.fn().mockResolvedValue(undefined)
    tenantStore.removeTenantUser = vi.fn().mockResolvedValue(undefined)
    tenantStore.removeTenantUserRole = vi.fn().mockResolvedValue(undefined)
    tenantStore.assignTenantUserRoles = vi.fn().mockResolvedValue(undefined)

    userSearchStore = useUserSearchStore()
    userSearchStore.searchUsers = vi.fn().mockResolvedValue([])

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
    it('fetches groups and roles on mount', async () => {
      tenantStore.tenants = [makeTenant({ id: toTenantId('tenantId') })]

      renderComponent('tenantId')

      await waitFor(() => {
        expect(groupStore.fetchGroups).toHaveBeenCalledExactlyOnceWith(
          toTenantId('tenantId'),
        )
      })
      expect(roleStore.fetchRoles).toHaveBeenCalledOnce()
    })

    it('does not display tenant users until initialization completes', async () => {
      let resolveGroups!: () => void
      groupStore.fetchGroups = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveGroups = resolve
          }),
      )

      renderComponent()

      expect(
        screen.queryByRole('heading', { name: 'Tenant users' }),
      ).not.toBeInTheDocument()

      resolveGroups()

      expect(
        await screen.findByRole('heading', { name: 'Tenant users' }),
      ).toBeVisible()
    })

    it('shows an error when fetching groups fails', async () => {
      groupStore.fetchGroups = vi.fn().mockRejectedValue(new Error())

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load groups',
        )
      })
    })

    it('shows an error when fetching roles fails', async () => {
      roleStore.fetchRoles = vi.fn().mockRejectedValue(new Error())

      renderComponent()

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to load roles',
        )
      })
    })

    it('displays content when both fetches fail', async () => {
      groupStore.fetchGroups = vi.fn().mockRejectedValue(new Error())
      roleStore.fetchRoles = vi.fn().mockRejectedValue(new Error())

      renderComponent()

      expect(
        await screen.findByRole('heading', { name: 'Tenant users' }),
      ).toBeVisible()
    })

    it('throws when the tenant cannot be found', async () => {
      tenantStore.tenants = []
      const errorHandler = vi.fn()
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/', component: { template: '<div />' } }],
      })

      render(TenantUserContainer, {
        global: {
          config: { errorHandler },
          plugins: [router, vuetify],
        },
        props: {
          tenantId: toTenantId('tenantIdMissing'),
        },
      })

      await waitFor(() => {
        expect(errorHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Tenant tenantIdMissing not found',
          }),
          expect.anything(),
          expect.any(String),
        )
      })
    })
  })

  describe('permissions', () => {
    it('allows a tenant owner to add tenant users', async () => {
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent('tenantId')

      expect(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      ).toBeVisible()
    })

    it('allows a user admin to add tenant users', async () => {
      const currentUser = makeUser({ roles: [makeRoleUserAdmin()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent('tenantId')

      expect(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      ).toBeVisible()
    })

    it('does not allow a non-admin to add tenant users', async () => {
      const currentUser = makeUser({ roles: [makeRoleServiceUser()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent('tenantId')

      expect(
        screen.queryByRole('button', { name: 'Add user to tenant' }),
      ).not.toBeInTheDocument()
    })
  })

  describe('user search', () => {
    it('opens and cancels the user search', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )

      expect(screen.getByText('Add a user to this tenant')).toBeVisible()

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(
        screen.getByRole('button', { name: 'Add user to tenant' }),
      ).toBeVisible()
    })

    it('searches users by first name', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'firstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))

      await waitFor(() => {
        expect(userSearchStore.searchUsers).toHaveBeenCalledWith(
          IDIR_SEARCH_TYPE.FIRST_NAME.value,
          'firstName',
        )
      })
    })

    it('displays search results', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([
        makeUserIdir({
          id: toUserId('userId1'),
          ssoUser: makeSsoUser({
            email: 'firstName.lastName@example.com',
            firstName: 'firstName',
            lastName: 'lastName',
          }),
        }),
      ])

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'firstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))

      expect(
        await screen.findByText('firstName.lastName@example.com'),
      ).toBeVisible()
    })

    it('shows an error when user search fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      userSearchStore.searchUsers = vi.fn().mockRejectedValue(new Error())

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'firstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'User search failed',
        )
      })
    })

    it('clears search results when the search text changes', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([
        makeUserIdir({
          ssoUser: makeSsoUser({
            email: 'firstName.lastName@example.com',
            firstName: 'firstName',
            lastName: 'lastName',
          }),
        }),
      ])

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      const searchInput = screen.getByRole('textbox', { name: 'Search text' })
      await user.type(searchInput, 'firstName')
      await user.click(screen.getByRole('button', { name: 'Search' }))
      expect(
        await screen.findByText('firstName.lastName@example.com'),
      ).toBeVisible()
      await user.type(searchInput, 'different')

      await waitFor(() => {
        expect(
          screen.queryByText('firstName.lastName@example.com'),
        ).not.toBeInTheDocument()
      })
    })
  })

  describe('adding users', () => {
    it('adds a selected user to the tenant', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const newUser = makeUserIdir({
        id: toUserId('userId2'),
        ssoUser: makeSsoUser({
          email: 'firstName.lastName@example.com',
          firstName: 'firstName',
          lastName: 'lastName',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([newUser])

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'firstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))
      const row = await screen.findByRole('row', {
        name: /firstName.lastName@example.com/i,
      })
      await user.click(row)
      await user.click(
        screen.getByRole('checkbox', {
          name: makeRoleServiceUser().description,
        }),
      )
      await user.click(screen.getByRole('button', { name: 'Add user' }))

      await waitFor(() => {
        expect(tenantStore.addTenantUser).toHaveBeenCalledWith(
          toTenantId('tenantId'),
          expect.objectContaining({ id: toUserId('userId2') }),
        )
      })
      expect(notificationMock.success).toHaveBeenCalledWith('User added')
    })

    it('adds a selected user to the chosen groups', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const newUser = makeUserIdir({
        id: toUserId('userId2'),
        ssoUser: makeSsoUser({
          email: 'firstName.lastName@example.com',
          firstName: 'firstName',
          lastName: 'lastName',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId1'), name: 'groupName1' }),
        makeGroup({ id: toGroupId('groupId2'), name: 'groupName2' }),
      ]
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([newUser])

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'firstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))
      await user.click(
        await screen.findByRole('row', {
          name: /firstName.lastName@example.com/i,
        }),
      )
      await user.click(
        screen.getByRole('checkbox', {
          name: makeRoleServiceUser().description,
        }),
      )
      await user.click(screen.getByRole('checkbox', { name: 'groupName1' }))
      await user.click(screen.getByRole('checkbox', { name: 'groupName2' }))
      await user.click(screen.getByRole('button', { name: 'Add user' }))

      await waitFor(() => {
        expect(groupStore.addGroupMember).toHaveBeenCalledTimes(2)
      })
      expect(groupStore.addGroupMember).toHaveBeenCalledWith(
        toTenantId('tenantId'),
        toGroupId('groupId1'),
        expect.objectContaining({ id: toUserId('userId2') }),
      )
      expect(groupStore.addGroupMember).toHaveBeenCalledWith(
        toTenantId('tenantId'),
        toGroupId('groupId2'),
        expect.objectContaining({ id: toUserId('userId2') }),
      )
      expect(notificationMock.success).toHaveBeenCalledWith(
        'User added to groups',
      )
    })

    it('shows an error when the user already belongs to the tenant', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const newUser = makeUserIdir({
        id: toUserId('userId2'),
        ssoUser: makeSsoUser({
          email: 'firstName.lastName@example.com',
          firstName: 'firstName',
          lastName: 'lastName',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([newUser])
      tenantStore.addTenantUser = vi
        .fn()
        .mockRejectedValue(new DuplicateEntityError())

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'firstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))
      await user.click(
        await screen.findByRole('row', {
          name: /firstName.lastName@example.com/i,
        }),
      )
      await user.click(
        screen.getByRole('checkbox', {
          name: makeRoleServiceUser().description,
        }),
      )
      await user.click(screen.getByRole('button', { name: 'Add user' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          expect.stringContaining('already a user in this tenant'),
        )
      })
      expect(groupStore.addGroupMember).not.toHaveBeenCalled()
    })

    it('shows an error when adding a user fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const newUser = makeUserIdir({
        id: toUserId('userId2'),
        ssoUser: makeSsoUser({
          email: 'firstName.lastName@example.com',
          firstName: 'firstName',
          lastName: 'lastName',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([newUser])
      tenantStore.addTenantUser = vi.fn().mockRejectedValue(new Error('fail'))

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'firstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))
      await user.click(
        await screen.findByRole('row', {
          name: /firstName.lastName@example.com/i,
        }),
      )
      await user.click(
        screen.getByRole('checkbox', {
          name: makeRoleServiceUser().description,
        }),
      )
      await user.click(screen.getByRole('button', { name: 'Add user' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to add user',
        )
      })
      expect(groupStore.addGroupMember).not.toHaveBeenCalled()
    })

    it('shows an error when adding the user to groups fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const newUser = makeUserIdir({
        id: toUserId('userId2'),
        ssoUser: makeSsoUser({
          email: 'firstName.lastName@example.com',
          firstName: 'firstName',
          lastName: 'lastName',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId1'), name: 'groupName1' }),
        makeGroup({ id: toGroupId('groupId2'), name: 'groupName2' }),
      ]
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([newUser])
      groupStore.addGroupMember = vi.fn().mockRejectedValue(new Error('fail'))

      renderComponent('tenantId')
      await user.click(
        await screen.findByRole('button', { name: 'Add user to tenant' }),
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'firstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))
      await user.click(
        await screen.findByRole('row', {
          name: /firstName.lastName@example.com/i,
        }),
      )
      await user.click(
        screen.getByRole('checkbox', {
          name: makeRoleServiceUser().description,
        }),
      )
      await user.click(screen.getByRole('checkbox', { name: 'groupName1' }))
      await user.click(screen.getByRole('button', { name: 'Add user' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to add user to groups',
        )
      })
    })
  })

  describe('removing users', () => {
    it('removes a user after confirmation', async () => {
      const user = userEvent.setup()
      const currentUser = makeUserIdir({
        id: toUserId('userId1'),
        roles: [makeRoleUserAdmin()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      const removeUser = makeUserIdir({
        id: toUserId('userId2'),
        roles: [makeRoleServiceUser()],
        ssoUser: makeSsoUser({
          email: 'firstName2.lastName2@example.com',
          firstName: 'firstName2',
          lastName: 'lastName2',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [currentUser, removeUser],
        }),
      ]

      renderComponent('tenantId')
      await screen.findByRole('heading', { name: 'Tenant users' })
      await user.click(
        await screen.findByRole('button', {
          name: 'Open menu for firstName2 lastName2',
        }),
      )
      await user.click(
        screen.getByLabelText('Remove user firstName2 lastName2'),
      )
      const dialog = await screen.findByRole('dialog')
      await user.click(
        within(dialog).getByRole('button', { name: 'Remove user' }),
      )

      await waitFor(() => {
        expect(tenantStore.removeTenantUser).toHaveBeenCalledExactlyOnceWith(
          toTenantId('tenantId'),
          toUserId('userId2'),
        )
      })

      expect(notificationMock.success).toHaveBeenCalledWith('User removed')
    })

    it('shows an error when removing a user fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUserIdir({
        id: toUserId('userId1'),
        roles: [makeRoleUserAdmin()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      const removeUser = makeUserIdir({
        id: toUserId('userId2'),
        roles: [makeRoleServiceUser()],
        ssoUser: makeSsoUser({
          email: 'firstName2.lastName2@example.com',
          firstName: 'firstName2',
          lastName: 'lastName2',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [currentUser, removeUser],
        }),
      ]
      tenantStore.removeTenantUser = vi
        .fn()
        .mockRejectedValue(new Error('fail'))

      renderComponent('tenantId')
      await screen.findByRole('heading', { name: 'Tenant users' })
      await user.click(
        screen.getByRole('button', {
          name: 'Open menu for firstName2 lastName2',
        }),
      )
      await user.click(
        screen.getByLabelText('Remove user firstName2 lastName2'),
      )
      const dialog = await screen.findByRole('dialog')
      await user.click(
        within(dialog).getByRole('button', { name: 'Remove user' }),
      )

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to remove user',
        )
      })
    })
  })

  describe('changing tenant roles', () => {
    it('removes roles without assigning new ones', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })

      const serviceRole = makeRoleServiceUser()
      const adminRole = makeRoleUserAdmin()
      roleStore.roles = [serviceRole, adminRole]

      const tenantUser = makeUserIdir({
        id: toUserId('userId2'),
        roles: [serviceRole, adminRole],
        ssoUser: makeSsoUser({
          firstName: 'firstName2',
          lastName: 'lastName2',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [currentUser, tenantUser],
        }),
      ]

      renderComponent('tenantId')
      await screen.findByRole('heading', { name: 'Tenant users' })
      await user.click(
        screen.getByRole('button', {
          name: 'Open menu for firstName2 lastName2',
        }),
      )
      await user.click(
        screen.getByLabelText('Edit tenant roles for firstName2 lastName2'),
      )

      const dialog = await screen.findByRole('dialog')
      await user.click(
        within(dialog).getByRole('checkbox', {
          name: `${ROLES.USER_ADMIN.title} role`,
        }),
      )
      await user.click(
        within(dialog).getByRole('button', { name: 'Save roles' }),
      )

      await waitFor(() => {
        expect(
          tenantStore.removeTenantUserRole,
        ).toHaveBeenCalledExactlyOnceWith(
          toTenantId('tenantId'),
          toUserId('userId2'),
          adminRole.id,
        )
      })

      expect(tenantStore.assignTenantUserRoles).not.toHaveBeenCalled()
      expect(notificationMock.success).toHaveBeenCalledWith(
        'Tenant roles updated',
      )
    })

    it('assigns and removes roles when saved', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })

      const serviceRole = makeRoleServiceUser()
      const adminRole = makeRoleUserAdmin()
      const ownerRole = makeRoleTenantOwner()
      roleStore.roles = [serviceRole, adminRole, ownerRole]

      const tenantUser = makeUserIdir({
        id: toUserId('userId2'),
        roles: [serviceRole, adminRole],
        ssoUser: makeSsoUser({
          firstName: 'firstName2',
          lastName: 'lastName2',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [currentUser, tenantUser],
        }),
      ]

      renderComponent('tenantId')
      await screen.findByRole('heading', { name: 'Tenant users' })
      await user.click(
        screen.getByRole('button', {
          name: 'Open menu for firstName2 lastName2',
        }),
      )
      await user.click(
        screen.getByLabelText('Edit tenant roles for firstName2 lastName2'),
      )

      const dialog = await screen.findByRole('dialog')
      await user.click(
        within(dialog).getByRole('checkbox', {
          name: `${ROLES.TENANT_OWNER.title} role`,
        }),
      )
      await user.click(
        within(dialog).getByRole('checkbox', {
          name: `${ROLES.USER_ADMIN.title} role`,
        }),
      )
      await user.click(
        within(dialog).getByRole('button', { name: 'Save roles' }),
      )

      await waitFor(() => {
        expect(tenantStore.assignTenantUserRoles).toHaveBeenCalledWith(
          expect.objectContaining({ id: toTenantId('tenantId') }),
          toUserId('userId2'),
          [ownerRole.id],
        )
      })
      expect(tenantStore.removeTenantUserRole).toHaveBeenCalledWith(
        toTenantId('tenantId'),
        toUserId('userId2'),
        adminRole.id,
      )
      expect(notificationMock.success).toHaveBeenCalledWith(
        'Tenant roles updated',
      )
    })

    it('shows an error when assigning tenant roles fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      const serviceRole = makeRoleServiceUser()
      const adminRole = makeRoleUserAdmin()
      const ownerRole = makeRoleTenantOwner()
      roleStore.roles = [serviceRole, adminRole, ownerRole]
      const tenantUser = makeUserIdir({
        id: toUserId('userId2'),
        roles: [serviceRole, adminRole],
        ssoUser: makeSsoUser({
          firstName: 'firstName2',
          lastName: 'lastName2',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [currentUser, tenantUser],
        }),
      ]
      tenantStore.assignTenantUserRoles = vi.fn().mockRejectedValue(new Error())

      renderComponent('tenantId')
      await screen.findByRole('heading', { name: 'Tenant users' })
      await user.click(
        screen.getByRole('button', {
          name: 'Open menu for firstName2 lastName2',
        }),
      )
      await user.click(
        screen.getByLabelText('Edit tenant roles for firstName2 lastName2'),
      )
      const dialog = await screen.findByRole('dialog')
      await user.click(
        within(dialog).getByRole('checkbox', {
          name: `${ROLES.TENANT_OWNER.title} role`,
        }),
      )
      await user.click(
        within(dialog).getByRole('checkbox', {
          name: `${ROLES.USER_ADMIN.title} role`,
        }),
      )
      await user.click(
        within(dialog).getByRole('button', { name: 'Save roles' }),
      )

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to update user roles',
        )
      })
      expect(tenantStore.assignTenantUserRoles).toHaveBeenCalledOnce()
      expect(tenantStore.removeTenantUserRole).not.toHaveBeenCalled()
      expect(notificationMock.success).not.toHaveBeenCalled()
    })
  })

  describe('removing roles', () => {
    it('removes a tenant role after confirmation', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      const role = makeRoleServiceUser()
      const tenantUser = makeUserIdir({
        id: toUserId('userId2'),
        roles: [role, makeRoleUserAdmin()],
        ssoUser: makeSsoUser({
          firstName: 'firstName2',
          lastName: 'lastName2',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [currentUser, tenantUser],
        }),
      ]

      renderComponent('tenantId')
      await screen.findByRole('heading', { name: 'Tenant users' })
      await user.click(
        screen.getByLabelText(
          `Remove role ${role.description} for firstName2 lastName2`,
        ),
      )
      const dialog = await screen.findByRole('dialog')
      await user.click(
        within(dialog).getByRole('button', { name: 'Remove role' }),
      )

      await waitFor(() => {
        expect(tenantStore.removeTenantUserRole).toHaveBeenCalledWith(
          toTenantId('tenantId'),
          toUserId('userId2'),
          role.id,
        )
      })
    })

    it('shows an error when removing a tenant role fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({
        id: toUserId('userId1'),
        roles: [makeRoleTenantOwner()],
        ssoUser: makeSsoUser({ ssoUserId: toSsoUserId('ssoUserId1') }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      const role = makeRoleServiceUser()
      const tenantUser = makeUserIdir({
        id: toUserId('userId2'),
        roles: [role, makeRoleUserAdmin()],
        ssoUser: makeSsoUser({
          firstName: 'firstName2',
          lastName: 'lastName2',
          ssoUserId: toSsoUserId('ssoUserId2'),
        }),
      })
      tenantStore.tenants = [
        makeTenant({
          id: toTenantId('tenantId'),
          users: [currentUser, tenantUser],
        }),
      ]
      tenantStore.removeTenantUserRole = vi.fn().mockRejectedValue(new Error())

      renderComponent('tenantId')
      await screen.findByRole('heading', { name: 'Tenant users' })
      await user.click(
        screen.getByLabelText(
          `Remove role ${role.description} for firstName2 lastName2`,
        ),
      )
      const dialog = await screen.findByRole('dialog')
      await user.click(
        within(dialog).getByRole('button', { name: 'Remove role' }),
      )

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to remove user role',
        )
      })
    })
  })

  describe('navigation', () => {
    it('navigates to the selected user details', async () => {
      const user = userEvent.setup()
      const tenantUser = makeUserIdir({
        id: toUserId('userId1'),
        roles: [makeRoleUserAdmin()],
        ssoUser: makeSsoUser({
          firstName: 'firstName2',
          lastName: 'lastName2',
        }),
      })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [tenantUser] }),
      ]

      const { router } = renderComponent('tenantId')
      await screen.findByRole('heading', { name: 'Tenant users' })
      await user.click(
        screen.getByRole('button', {
          name: 'Open menu for firstName2 lastName2',
        }),
      )
      await user.click(
        screen.getByLabelText('View user details for firstName2 lastName2'),
      )

      await waitFor(() => {
        expect(router.currentRoute.value.fullPath).toBe(
          '/tenants/tenantId/users/userId1',
        )
      })
    })
  })
})
