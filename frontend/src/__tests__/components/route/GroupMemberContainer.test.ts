import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import {
  makeGroup,
  makeGroupUser,
  makeRoleTenantOwner,
  makeSsoUser,
  makeTenant,
  makeUser,
  makeUserIdir,
} from '@/__tests__/__factories__'
import { createMockAuthStore } from '@/__tests__/__helpers__/useAuthStore.mock'

import GroupMemberContainer from '@/components/route/GroupMemberContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import { toGroupId } from '@/models/group.model'
import { toGroupUserId } from '@/models/groupuser.model'
import { toTenantId } from '@/models/tenant.model'
import { toUserId } from '@/models/user.model'
import vuetify from '@/plugins/vuetify'
import { useGroupStore } from '@/stores/useGroupStore'
import { useTenantStore } from '@/stores/useTenantStore'
import { useUserSearchStore } from '@/stores/useUserSearchStore'
import { IDIR_SEARCH_TYPE } from '@/utils/constants'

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
  render(GroupMemberContainer, {
    props: {
      groupId: toGroupId(groupId),
      tenantId: toTenantId(tenantId),
    },
    global: {
      plugins: [vuetify],
    },
  })

describe('GroupMemberContainer', () => {
  let groupStore: ReturnType<typeof useGroupStore>
  let tenantStore: ReturnType<typeof useTenantStore>
  let userSearchStore: ReturnType<typeof useUserSearchStore>
  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    setActivePinia(createPinia())

    currentAuthStore = createMockAuthStore({
      user: makeUser(),
    })

    groupStore = useGroupStore()
    groupStore.groups = [makeGroup({ id: toGroupId('groupIdDefault') })]
    groupStore.addGroupUser = vi.fn()
    groupStore.removeGroupUser = vi.fn()

    tenantStore = useTenantStore()
    tenantStore.tenants = [makeTenant({ id: toTenantId('tenantIdDefault') })]

    userSearchStore = useUserSearchStore()
    userSearchStore.searchUsers = vi.fn()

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

  it('renders the resolved group members', () => {
    const member = makeUser({
      ssoUser: makeSsoUser({
        firstName: 'firstName',
        lastName: 'lastName',
      }),
    })
    groupStore.groups = [
      makeGroup({
        id: toGroupId('groupId'),
        groupUsers: [
          makeGroupUser({ id: toGroupUserId('groupUserId'), user: member }),
        ],
      }),
    ]
    tenantStore.tenants = [makeTenant({ id: toTenantId('tenantId') })]

    renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })

    expect(
      screen.getByRole('heading', { name: 'Group members' }),
    ).toBeInTheDocument()
    expect(screen.getByText('firstName')).toBeInTheDocument()
    expect(screen.getByText('lastName')).toBeInTheDocument()
  })

  describe('adding a member', () => {
    it('searches for users and displays the results', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      const searchResult = makeUser({
        id: toUserId('userId'),
        ssoUser: makeSsoUser({
          firstName: 'searchFirstName',
          lastName: 'searchLastName',
        }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [] }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([searchResult])

      renderComponent({
        groupId: 'groupId',
        tenantId: 'tenantId',
      })

      await user.click(screen.getByRole('button', { name: 'Add group member' }))

      expect(
        screen.getByRole('heading', { name: 'Add a member to this group' }),
      ).toBeInTheDocument()

      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'Search',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))

      await waitFor(() => {
        expect(userSearchStore.searchUsers).toHaveBeenCalledWith(
          IDIR_SEARCH_TYPE.FIRST_NAME.value,
          'Search',
        )
      })
      expect(screen.getByText('searchFirstName')).toBeInTheDocument()
      expect(screen.getByText('searchLastName')).toBeInTheDocument()
    })

    it('adds the selected user and shows a success notification', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [] }),
      ]
      groupStore.addGroupUser = vi.fn().mockResolvedValue(undefined)
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const searchResult = makeUser({
        id: toUserId('userId'),
        ssoUser: makeSsoUser({
          displayName: 'searchDisplayName',
          firstName: 'searchFirstName',
          lastName: 'searchLastName',
        }),
      })
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([searchResult])

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Add group member' }))
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'searchFirstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))
      await user.click(screen.getByText('searchFirstName'))
      await user.click(screen.getByRole('button', { name: 'Add member' }))

      await waitFor(() => {
        expect(groupStore.addGroupUser).toHaveBeenCalledWith(
          'tenantId',
          'groupId',
          searchResult,
        )
      })
      expect(notificationMock.success).toHaveBeenCalledWith(
        'Member added to group and tenant as a service user',
      )
      expect(
        screen.queryByRole('heading', { name: 'Search results' }),
      ).not.toBeInTheDocument()
    })

    it('shows a duplicate-member error', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      const searchResult = makeUser({
        id: toUserId('userId'),
        ssoUser: makeSsoUser({
          displayName: 'searchDisplayName',
          firstName: 'searchFirstName',
          lastName: 'searchLastName',
        }),
      })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [] }),
      ]
      groupStore.addGroupUser = vi
        .fn()
        .mockRejectedValue(new DuplicateEntityError())
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([searchResult])

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Add group member' }))
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'searchFirstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))
      await user.click(await screen.findByText('searchFirstName'))
      await user.click(screen.getByRole('button', { name: 'Add member' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Cannot add member "searchDisplayName": already a member in this group',
        )
      })
      expect(
        screen.queryByRole('heading', { name: 'Search results' }),
      ).not.toBeInTheDocument()
    })

    it('shows a generic error when adding the member fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [] }),
      ]
      groupStore.addGroupUser = vi
        .fn()
        .mockRejectedValue(new Error('unexpected'))
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const searchResult = makeUser({
        id: toUserId('userId'),
        ssoUser: makeSsoUser({
          firstName: 'searchFirstName',
          lastName: 'searchLastName',
        }),
      })
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([searchResult])

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Add group member' }))
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'searchFirstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))
      await user.click(await screen.findByText('searchFirstName'))
      await user.click(screen.getByRole('button', { name: 'Add member' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to add member to group',
        )
      })
    })

    it('clears the search results when the search changes', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [] }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const searchResult = makeUser({
        id: toUserId('userId'),
        ssoUser: makeSsoUser({
          firstName: 'searchFirstName',
          lastName: 'searchLastName',
        }),
      })
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([searchResult])

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Add group member' }))
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'searchFirstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))

      expect(
        await screen.findByRole('heading', { name: 'Search results' }),
      ).toBeInTheDocument()

      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        ' changed',
      )

      expect(
        screen.queryByRole('heading', { name: 'Search results' }),
      ).not.toBeInTheDocument()
    })

    it('clears the search results when cancelled', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [] }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      const searchResult = makeUser({
        id: toUserId('userId'),
        ssoUser: makeSsoUser({
          firstName: 'searchFirstName',
          lastName: 'searchLastName',
        }),
      })
      userSearchStore.searchUsers = vi.fn().mockResolvedValue([searchResult])

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Add group member' }))
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'searchFirstName',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))

      expect(
        await screen.findByRole('heading', { name: 'Search results' }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(
        screen.queryByRole('heading', { name: 'Search results' }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('heading', { name: 'Add a member to this group' }),
      ).not.toBeInTheDocument()
    })

    it('shows an error when the user search fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [] }),
      ]
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]
      userSearchStore.searchUsers = vi
        .fn()
        .mockRejectedValue(new Error('unexpected'))

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })
      await user.click(screen.getByRole('button', { name: 'Add group member' }))
      await user.type(
        screen.getByRole('textbox', { name: 'Search text' }),
        'Search',
      )
      await user.click(screen.getByRole('button', { name: 'Search' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Member search failed',
        )
      })
      expect(
        screen.queryByRole('heading', { name: 'Search results' }),
      ).not.toBeInTheDocument()
    })
  })

  describe('removing a member', () => {
    it('removes the selected member and shows a success notification', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      const member = makeUserIdir({
        ssoUser: makeSsoUser({
          firstName: 'memberFirstName',
          lastName: 'memberLastName',
        }),
      })
      const groupUser = makeGroupUser({
        id: toGroupUserId('groupUserId'),
        user: member,
      })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [groupUser] }),
      ]
      groupStore.removeGroupUser = vi.fn().mockResolvedValue(undefined)
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })

      await user.click(
        screen.getByRole('button', {
          name: 'Open menu for memberFirstName memberLastName',
        }),
      )
      await user.click(screen.getByText('Remove member', { exact: true }))

      expect(
        screen.getByRole('heading', { name: 'Confirm remove member' }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Remove member' }))

      await waitFor(() => {
        expect(groupStore.removeGroupUser).toHaveBeenCalledWith(
          toTenantId('tenantId'),
          toGroupId('groupId'),
          toGroupUserId('groupUserId'),
        )
      })
      expect(notificationMock.success).toHaveBeenCalledWith('Member removed')
    })

    it('shows an error when removing the member fails', async () => {
      const user = userEvent.setup()
      const currentUser = makeUser({ roles: [makeRoleTenantOwner()] })
      currentAuthStore = createMockAuthStore({ user: currentUser })
      const member = makeUserIdir({
        ssoUser: makeSsoUser({
          firstName: 'memberFirstName',
          lastName: 'memberLastName',
        }),
      })
      const groupUser = makeGroupUser({
        id: toGroupUserId('groupUserId'),
        user: member,
      })
      groupStore.groups = [
        makeGroup({ id: toGroupId('groupId'), groupUsers: [groupUser] }),
      ]
      groupStore.removeGroupUser = vi
        .fn()
        .mockRejectedValue(new Error('unexpected'))
      tenantStore.tenants = [
        makeTenant({ id: toTenantId('tenantId'), users: [currentUser] }),
      ]

      renderComponent({ groupId: 'groupId', tenantId: 'tenantId' })

      await user.click(
        screen.getByRole('button', {
          name: 'Open menu for memberFirstName memberLastName',
        }),
      )
      await user.click(screen.getByText('Remove member', { exact: true }))
      await user.click(screen.getByRole('button', { name: 'Remove member' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to remove member from group',
        )
      })
    })
  })
})
