import { defineStore } from 'pinia'
import { ref } from 'vue'

import { groupMapper } from '@/mappers/group.mapper'
import { groupMemberMapper } from '@/mappers/groupmember.mapper'
import { groupServiceMapper } from '@/mappers/groupservice.mapper'
import {
  Group,
  type GroupDetailFields,
  type GroupId,
} from '@/models/group.model'
import { type GroupMemberId } from '@/models/groupmember.model'
import { GroupService } from '@/models/groupservice.model'
import { type TenantId } from '@/models/tenant.model'
import { User } from '@/models/user.model'
import { groupService } from '@/services/group.service'
import { serviceService } from '@/services/service.service'

/**
 * Pinia store for managing groups and group users.
 */
export const useGroupStore = defineStore('group', () => {
  const groups = ref<Group[]>([])
  const groupServices = ref<GroupService[]>([])

  // Private methods

  /**
   * Inserts a group in the store.
   *
   * @param group - The group to insert.
   */
  const insertGroup = (group: Group) => {
    groups.value.push(group)
  }

  /**
   * Inserts or updates a group in the store.
   *
   * @param group - The group to insert or update.
   * @returns The inserted or updated group.
   */
  const upsertGroup = (group: Group): Group => {
    const index = groups.value.findIndex((g) => g.id === group.id)
    if (index === -1) {
      insertGroup(group)
    } else {
      groups.value[index] = group
    }

    return group
  }

  // Exported Methods

  /**
   * Creates a new group and adds it to the store.
   *
   * @param tenantId - The ID of the tenant.
   * @param name - The name of the group.
   * @param description - The description of the group.
   * @returns The created group.
   */
  const addGroup = async (
    tenantId: TenantId,
    name: string,
    description: string,
  ): Promise<Group> => {
    const groupApiData = await groupService.createGroup(
      tenantId,
      name,
      description,
    )
    const group = groupMapper.fromApiData(groupApiData)

    insertGroup(group)

    return group
  }

  /**
   * Adds a user to a group.
   *
   * @param tenantId - The ID of the tenant.
   * @param groupId - The ID of the group.
   * @param user - The user to add to the group.
   * @throws If the group is not found in the store.
   * @returns A promise that resolves when the user is added to the group.
   */
  const addGroupMember = async (
    tenantId: TenantId,
    groupId: GroupId,
    user: User,
  ): Promise<void> => {
    // Grab the existing group from the store, to confirm the ID and for use
    // later.
    const group = getGroup(groupId)
    if (!group) {
      throw new Error(`Group with ID ${groupId} not found`)
    }

    const groupMemberApiData = await groupService.addUserToGroup(
      tenantId,
      groupId,
      user,
    )
    const member = groupMemberMapper.fromApiData(groupMemberApiData)

    group.members.push(member)
  }

  /**
   * Fetches a single group from the API and updates the store.
   *
   * @param tenantId - The ID of the tenant.
   * @param groupId - The ID of the group.
   * @returns A promise that resolves to the fetched group.
   */
  const fetchGroup = async (
    tenantId: TenantId,
    groupId: GroupId,
  ): Promise<Group> => {
    const groupApiData = await groupService.getGroup(tenantId, groupId)
    const group = groupMapper.fromApiData(groupApiData)

    return upsertGroup(group)
  }

  /**
   * Fetches all groups for a tenant from the API and updates the store.
   *
   * @param tenantId - The ID of the tenant.
   * @returns A promise that resolves when the groups are fetched and the store
   *   is updated.
   */
  const fetchGroups = async (tenantId: TenantId): Promise<void> => {
    const groupApiData = await groupService.getTenantGroups(tenantId)
    groups.value = groupApiData.map(groupMapper.fromApiData)
  }

  /**
   * Get the group services from the api (includes whether or not they are
   * enabled).
   *
   * @param tenantId - The ID of the tenant.
   * @param groupId - The ID of the group.
   * @throws {Error} If the group is not found in the store.
   * @returns A promise that resolves when the roles are fetched.
   */
  const fetchGroupServices = async (
    tenantId: TenantId,
    groupId: GroupId,
  ): Promise<void> => {
    const groupApiData = await serviceService.getTenantGroupServices(
      tenantId,
      groupId,
    )
    groupServices.value = groupApiData.map(groupServiceMapper.fromApiData)
  }

  /**
   * Retrieves a group by its ID from the store.
   *
   * @param groupId - The ID of the group.
   * @returns The group if found, otherwise undefined.
   */
  const getGroup = (groupId: GroupId): Group | undefined => {
    return groups.value.find((g) => g.id === groupId)
  }

  /**
   * Removes a user from a group.
   *
   * @param tenantId - The ID of the tenant.
   * @param groupId - The ID of the group.
   * @param groupMemberId - The ID of the group member to remove.
   * @throws {Error} If the group is not found in the store.
   * @returns A promise that resolves when the group member is removed from the group.
   */
  const removeGroupMember = async (
    tenantId: TenantId,
    groupId: GroupId,
    groupMemberId: GroupMemberId,
  ): Promise<void> => {
    // Grab the existing group from the store, to confirm the ID and for use
    // later.
    const group = getGroup(groupId)
    if (!group) {
      throw new Error(`Group with ID ${groupId} not found`)
    }

    await groupService.removeMemberFromGroup(tenantId, groupId, groupMemberId)

    // Update group members after removing
    const memberIndex = group.members.findIndex((m) => m.id === groupMemberId)
    if (memberIndex !== -1) {
      group.members.splice(memberIndex, 1)
    }
  }

  /**
   * Updates the name and description of a group.
   *
   * @param tenantId - The ID of the tenant.
   * @param groupId - The ID of the group.
   * @param groupDetails - The new group details.
   * @throws {Error} If the group is not found in the store.
   * @returns A promise that resolves when the group details are updated.
   */
  const updateGroupDetails = async (
    tenantId: TenantId,
    groupId: GroupId,
    groupDetails: GroupDetailFields,
  ): Promise<Group> => {
    // Grab the existing group from the store, to confirm the ID and for use
    // later.
    const group = getGroup(groupId)
    if (!group) {
      throw new Error(`Group with ID ${groupId} not found`)
    }

    const groupApiData = await groupService.updateGroup(
      tenantId,
      groupId,
      groupDetails.name,
      groupDetails.description,
    )
    const updatedGroup = groupMapper.fromApiData(groupApiData)

    // Data returned from updateGroup does not include groupUsers, so be sure
    // not to lose them.
    updatedGroup.members = group.members

    return upsertGroup(updatedGroup)
  }

  /**
   * Updates the service roles of a group.
   *
   * @param tenantId - The ID of the tenant.
   * @param groupId - The ID of the group.
   * @param data - The new group service roles.
   * @returns A promise that resolves when the group service roles are updated.
   */
  const updateGroupServiceRoles = async (
    tenantId: TenantId,
    groupId: GroupId,
    updatedGroupServices: GroupService[],
  ): Promise<void> => {
    await serviceService.updateTenantGroupServiceRoles(
      tenantId,
      groupId,
      updatedGroupServices,
    )
    groupServices.value = updatedGroupServices
  }

  return {
    groups,
    groupServices,

    addGroup,
    addGroupMember,
    fetchGroup,
    fetchGroups,
    fetchGroupServices,
    getGroup,
    removeGroupMember,
    updateGroupDetails,
    updateGroupServiceRoles,
  }
})
