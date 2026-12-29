import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import {
  makeGroup,
  makeGroupApiData,
  makeGroupMember,
  makeGroupMemberApiData,
  makeGroupService,
  makeGroupServiceApiData,
  makeGroupServiceRole,
  makeServiceApiData,
  makeUser,
} from '@/__tests__/__factories__'

import type { GroupApiData } from '@/mappers/group.mapper'
import { Group, type GroupDetailFields, toGroupId } from '@/models/group.model'
import { GroupMember, toGroupMemberId } from '@/models/groupmember.model'
import { toGroupServiceId } from '@/models/groupservice.model'
import { toGroupServiceRoleId } from '@/models/groupservicerole.model'
import { toServiceId } from '@/models/service.model'
import { toTenantId } from '@/models/tenant.model'
import { groupService } from '@/services/group.service'
import { serviceService } from '@/services/service.service'
import { useGroupStore } from '@/stores/useGroupStore'

vi.mock('@/services/group.service', () => ({
  groupService: {
    addUserToGroup: vi.fn(),
    createGroup: vi.fn(),
    getGroup: vi.fn(),
    getTenantGroups: vi.fn(),
    removeMemberFromGroup: vi.fn(),
    updateGroup: vi.fn(),
  },
}))

vi.mock('@/services/service.service', () => ({
  serviceService: {
    getTenantGroupServices: vi.fn(),
    updateTenantGroupServiceRoles: vi.fn(),
  },
}))

describe('useGroupStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('starts with default values', () => {
    const store = useGroupStore()

    expect(store.groups).toEqual([])
    expect(store.groupServices).toEqual([])
  })

  describe('addGroup', () => {
    it('creates a new group in the store', async () => {
      const store = useGroupStore()
      const groupApiData = makeGroupApiData({
        description: 'groupDescription',
        id: toGroupId('groupId'),
        name: 'groupName',
      })
      vi.mocked(groupService.createGroup).mockResolvedValue(groupApiData)

      expect(store.groups).toHaveLength(0)

      await store.addGroup(
        toTenantId('tenantId'),
        'groupName',
        'groupDescription',
      )

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0].description).toBe('groupDescription')
      expect(store.groups[0].id).toBe('groupId')
      expect(store.groups[0].name).toBe('groupName')
    })

    it('does not alter the state on api error', async () => {
      const store = useGroupStore()
      const group = makeGroup({
        description: 'groupDescription',
        id: toGroupId('groupId'),
        name: 'groupName',
      })
      store.groups = [group]
      vi.mocked(groupService.createGroup).mockRejectedValueOnce(
        new Error('API error'),
      )

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0].description).toBe('groupDescription')
      expect(store.groups[0].id).toBe('groupId')
      expect(store.groups[0].name).toBe('groupName')

      await expect(
        store.addGroup(
          toTenantId('tenantId'),
          'groupName2',
          'groupDescription2',
        ),
      ).rejects.toThrow()

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0].description).toBe('groupDescription')
      expect(store.groups[0].id).toBe('groupId')
      expect(store.groups[0].name).toBe('groupName')
    })
  })

  describe('addGroupMember', () => {
    it('appends a member to the group', async () => {
      const store = useGroupStore()
      const group = makeGroup({ members: [], id: toGroupId('groupId') })
      store.groups = [group]
      const groupMemberApiData = makeGroupMemberApiData({
        id: toGroupMemberId('groupMemberId'),
      })
      vi.mocked(groupService.addUserToGroup).mockResolvedValue(
        groupMemberApiData,
      )

      expect(store.groups[0].members).toHaveLength(0)

      await store.addGroupMember(
        toTenantId('tenantId'),
        toGroupId('groupId'),
        makeUser(),
      )

      expect(store.groups[0].members).toHaveLength(1)
      expect(store.groups[0].members[0]).toBeInstanceOf(GroupMember)
      expect(store.groups[0].members[0].id).toBe('groupMemberId')
    })

    it('does not alter the state on api error', async () => {
      const store = useGroupStore()
      const group = makeGroup({ members: [], id: toGroupId('groupId') })
      store.groups = [group]
      vi.mocked(groupService.addUserToGroup).mockRejectedValueOnce(
        new Error('API error'),
      )

      expect(store.groups[0].members).toHaveLength(0)

      await expect(
        store.addGroupMember(
          toTenantId('tenantId'),
          toGroupId('groupId'),
          makeUser(),
        ),
      ).rejects.toThrow()

      expect(store.groups[0].members).toHaveLength(0)
    })

    it('throws when group is not in the store', async () => {
      const store = useGroupStore()

      await expect(
        store.addGroupMember(
          toTenantId('tenantId'),
          toGroupId('groupId'),
          makeUser(),
        ),
      ).rejects.toThrow('Group with ID groupId not found')
    })
  })

  describe('fetchGroup', () => {
    it('inserts the fetched group', async () => {
      const store = useGroupStore()
      const groupApiData = makeGroupApiData({
        id: toGroupId('groupId'),
      })
      vi.mocked(groupService.getGroup).mockResolvedValue(groupApiData)

      await store.fetchGroup(toTenantId('tenantId'), toGroupId('groupId'))

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0]).toBeInstanceOf(Group)
      expect(store.groups[0].id).toBe('groupId')
    })

    it('updates the fetched group', async () => {
      const store = useGroupStore()
      const group = makeGroup({
        description: 'groupDescription',
        id: toGroupId('groupId'),
        name: 'groupName',
      })
      store.groups = [group]
      const groupApiData = makeGroupApiData({
        description: 'groupDescriptionNew',
        id: toGroupId('groupId'),
        name: 'groupNameNew',
      })
      vi.mocked(groupService.getGroup).mockResolvedValue(groupApiData)

      await store.fetchGroup(toTenantId('tenantId'), toGroupId('groupId'))

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0]).toBeInstanceOf(Group)
      expect(store.groups[0].description).toBe('groupDescriptionNew')
      expect(store.groups[0].id).toBe('groupId')
      expect(store.groups[0].name).toBe('groupNameNew')
    })

    it('does not alter the state on api error', async () => {
      const store = useGroupStore()
      const group = makeGroup({ members: [], id: toGroupId('groupId') })
      store.groups = [group]
      vi.mocked(groupService.getGroup).mockRejectedValueOnce(
        new Error('API error'),
      )

      expect(store.groups).toHaveLength(1)

      await expect(
        store.fetchGroup(toTenantId('tenantId'), toGroupId('groupId2')),
      ).rejects.toThrow()

      expect(store.groups).toHaveLength(1)
    })
  })

  describe('fetchGroups', () => {
    it('overwrites store with results', async () => {
      const store = useGroupStore()
      const group = makeGroup({
        description: 'groupDescription',
        id: toGroupId('groupId'),
        name: 'groupName',
      })
      store.groups = [group]
      const groupApiData = makeGroupApiData({
        description: 'groupDescription2',
        id: toGroupId('groupId2'),
        name: 'groupName2',
      })
      vi.mocked(groupService.getTenantGroups).mockResolvedValue([groupApiData])

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0].description).toBe('groupDescription')
      expect(store.groups[0].id).toBe('groupId')
      expect(store.groups[0].name).toBe('groupName')

      await store.fetchGroups(toTenantId('tenantId'))

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0].description).toBe('groupDescription2')
      expect(store.groups[0].id).toBe('groupId2')
      expect(store.groups[0].name).toBe('groupName2')
    })

    it('does not alter the state on api error', async () => {
      const store = useGroupStore()
      const group = makeGroup({
        description: 'groupDescription',
        id: toGroupId('groupId'),
        name: 'groupName',
      })
      store.groups = [group]
      vi.mocked(groupService.getTenantGroups).mockRejectedValueOnce(
        new Error('API error'),
      )

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0].description).toBe('groupDescription')
      expect(store.groups[0].id).toBe('groupId')
      expect(store.groups[0].name).toBe('groupName')

      await expect(store.fetchGroups(toTenantId('tenantId'))).rejects.toThrow()

      expect(store.groups).toHaveLength(1)
      expect(store.groups[0].description).toBe('groupDescription')
      expect(store.groups[0].id).toBe('groupId')
      expect(store.groups[0].name).toBe('groupName')
    })
  })

  describe('fetchGroupServices', () => {
    it('inserts the fetched group service', async () => {
      const store = useGroupStore()
      const groupServiceApiData = makeGroupServiceApiData({
        clientIdentifier: 'groupServiceClientIdentifier',
        description: 'groupServiceDescription',
        displayName: 'groupServiceDisplayName',
        id: toGroupServiceId('groupServiceId'),
      })
      vi.mocked(serviceService.getTenantGroupServices).mockResolvedValue([
        groupServiceApiData,
      ])

      expect(store.groupServices).toHaveLength(0)

      await store.fetchGroupServices(
        toTenantId('tenantId'),
        toGroupId('groupId'),
      )

      expect(store.groupServices).toHaveLength(1)
      expect(store.groupServices[0].clientIdentifier).toBe(
        'groupServiceClientIdentifier',
      )
      expect(store.groupServices[0].description).toBe('groupServiceDescription')
      expect(store.groupServices[0].displayName).toBe('groupServiceDisplayName')
      expect(store.groupServices[0].id).toBe('groupServiceId')
    })

    it('does not alter the state on api error', async () => {
      const store = useGroupStore()
      const groupService = makeGroupService({
        clientIdentifier: 'groupServiceClientIdentifier',
        description: 'groupServiceDescription',
        displayName: 'groupServiceDisplayName',
        id: toGroupServiceId('groupServiceId'),
      })
      store.groupServices = [groupService]
      vi.mocked(serviceService.getTenantGroupServices).mockRejectedValueOnce(
        new Error('API error'),
      )

      expect(store.groupServices).toHaveLength(1)
      expect(store.groupServices[0].clientIdentifier).toBe(
        'groupServiceClientIdentifier',
      )
      expect(store.groupServices[0].description).toBe('groupServiceDescription')
      expect(store.groupServices[0].displayName).toBe('groupServiceDisplayName')
      expect(store.groupServices[0].id).toBe('groupServiceId')

      await expect(
        store.fetchGroupServices(toTenantId('tenantId'), toGroupId('groupId')),
      ).rejects.toThrow()

      expect(store.groupServices).toHaveLength(1)
      expect(store.groupServices[0].clientIdentifier).toBe(
        'groupServiceClientIdentifier',
      )
      expect(store.groupServices[0].description).toBe('groupServiceDescription')
      expect(store.groupServices[0].displayName).toBe('groupServiceDisplayName')
      expect(store.groupServices[0].id).toBe('groupServiceId')
    })
  })

  describe('getGroup', () => {
    it('returns the group', () => {
      const store = useGroupStore()
      const group = makeGroup({
        description: 'groupDescription',
        id: toGroupId('groupId'),
        name: 'groupName',
      })
      store.groups = [group]

      const returnedGroup = store.getGroup(toGroupId('groupId'))

      expect(returnedGroup).toBeDefined()
      expect(returnedGroup?.description).toBe('groupDescription')
      expect(returnedGroup?.id).toBe('groupId')
      expect(returnedGroup?.name).toBe('groupName')
    })

    it('returns undefined if not found', () => {
      const store = useGroupStore()

      const returnedGroup = store.getGroup(toGroupId('groupId'))

      expect(returnedGroup).toBeUndefined()
    })
  })

  describe('removeGroupMember', () => {
    it('removes the member from the group', async () => {
      const store = useGroupStore()
      const targetUserId = toGroupMemberId('groupUserId2')
      const group = makeGroup({
        members: [
          makeGroupMember({ id: toGroupMemberId('groupUserId') }),
          makeGroupMember({ id: targetUserId }),
        ],
        id: toGroupId('groupId'),
      })
      store.groups = [group]

      await store.removeGroupMember(
        toTenantId('tenantId'),
        toGroupId('groupId'),
        targetUserId,
      )

      expect(store.groups[0].members).toHaveLength(1)
      expect(store.groups[0].members[0].id).toBe('groupUserId')
    })

    it('does not alter the state on api error', async () => {
      const store = useGroupStore()
      const group = makeGroup({
        members: [makeGroupMember({ id: toGroupMemberId('groupUserId') })],
        id: toGroupId('groupId'),
      })
      store.groups = [group]
      vi.mocked(groupService.removeMemberFromGroup).mockRejectedValueOnce(
        new Error('API error'),
      )

      expect(store.groups[0].members).toHaveLength(1)
      expect(store.groups[0].members[0].id).toBe('groupUserId')

      await expect(
        store.removeGroupMember(
          toTenantId('tenantId'),
          toGroupId('groupId'),
          toGroupMemberId('groupUserId'),
        ),
      ).rejects.toThrow()

      expect(store.groups[0].members).toHaveLength(1)
      expect(store.groups[0].members[0].id).toBe('groupUserId')
    })

    it('throws when group is not in the store', async () => {
      const store = useGroupStore()

      await expect(
        store.removeGroupMember(
          toTenantId('tenantId'),
          toGroupId('groupId'),
          toGroupMemberId('groupUserId'),
        ),
      ).rejects.toThrow('Group with ID groupId not found')
    })

    it('handles removing a user id not present in groupMembers', async () => {
      const store = useGroupStore()
      const group = makeGroup({
        members: [makeGroupMember({ id: toGroupMemberId('groupUserId') })],
        id: toGroupId('groupId'),
      })
      store.groups = [group]

      await store.removeGroupMember(
        toTenantId('tenantId'),
        toGroupId('groupId'),
        toGroupMemberId('groupUserId2'),
      )

      expect(store.groups[0].members).toHaveLength(1)
      expect(store.groups[0].members[0].id).toBe('groupUserId')
    })
  })

  describe('updateGroupDetails', () => {
    it('updates name and description on the local group object', async () => {
      const store = useGroupStore()
      const group = makeGroup({
        createdBy: 'groupCreatedBy',
        createdDate: 'groupCreatedDate',
        description: 'groupDescription',
        id: toGroupId('groupId'),
        name: 'groupName',
      })
      store.groups = [group]
      const updatedData: GroupApiData = {
        createdBy: group.createdBy,
        createdDateTime: group.createdDate,
        description: 'groupDescriptionNew',
        id: group.id,
        name: 'groupNameNew',
      }
      vi.mocked(groupService.updateGroup).mockResolvedValue(updatedData)

      const updatedGroup = await store.updateGroupDetails(
        toTenantId('tenantId'),
        group.id,
        {
          description: 'groupDescriptionNew',
          name: 'groupNameNew',
        },
      )

      expect(store.groups[0].description).toBe('groupDescriptionNew')
      expect(store.groups[0].name).toBe('groupNameNew')
      expect(updatedGroup.description).toBe('groupDescriptionNew')
      expect(updatedGroup.name).toBe('groupNameNew')
    })

    it('throws when group is not in the store', async () => {
      const store = useGroupStore()

      await expect(
        store.updateGroupDetails(toTenantId('tenantId'), toGroupId('groupId'), {
          description: '',
          name: '',
        } as GroupDetailFields),
      ).rejects.toThrow('Group with ID groupId not found')
    })
  })

  describe('updateGroupServiceRoles', () => {
    it('calls the service with the updated group services', async () => {
      const store = useGroupStore()
      const services = [
        makeGroupService({
          id: toGroupServiceId('groupServiceId'),
          roles: [
            makeGroupServiceRole({
              id: toGroupServiceRoleId('groupServiceRoleId'),
              isEnabled: true,
            }),
          ],
        }),
      ]
      vi.mocked(serviceService.updateTenantGroupServiceRoles).mockResolvedValue(
        [],
      )

      await store.updateGroupServiceRoles(
        toTenantId('tenantId'),
        toGroupId('groupId'),
        services,
      )

      expect(serviceService.updateTenantGroupServiceRoles).toHaveBeenCalledWith(
        toTenantId('tenantId'),
        toGroupId('groupId'),
        services,
      )
    })

    it('updates the store on success', async () => {
      const store = useGroupStore()
      const groupService = makeGroupService({
        id: toGroupServiceId('groupServiceId'),
      })
      const groupServiceApiData = makeServiceApiData({
        id: toServiceId('serviceId'),
      })
      vi.mocked(serviceService.updateTenantGroupServiceRoles).mockResolvedValue(
        [groupServiceApiData],
      )

      await store.updateGroupServiceRoles(
        toTenantId('tenantId'),
        toGroupId('groupId'),
        [groupService],
      )

      expect(store.groupServices).toHaveLength(1)
      expect(store.groupServices[0].id).toBe('groupServiceId')
    })

    it('does not alter the state on api error', async () => {
      const store = useGroupStore()
      const groupService = makeGroupService({
        id: toGroupServiceId('groupServiceId'),
      })
      store.groupServices = [groupService]
      vi.mocked(
        serviceService.updateTenantGroupServiceRoles,
      ).mockRejectedValueOnce(new Error('API error'))

      await expect(
        store.updateGroupServiceRoles(
          toTenantId('tenantId'),
          toGroupId('groupId'),
          [makeGroupService({ id: toGroupServiceId('groupServiceId2') })],
        ),
      ).rejects.toThrow()

      expect(store.groupServices).toHaveLength(1)
      expect(store.groupServices[0].id).toBe('groupServiceId')
    })
  })
})
