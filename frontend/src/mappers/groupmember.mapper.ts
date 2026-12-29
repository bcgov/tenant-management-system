import { type UserApiData, userMapper } from '@/mappers/user.mapper'
import { GroupMember } from '@/models/groupmember.model'
import { type ApiEnvelope } from '@/services/api'

export type GroupMemberApiEnvelope = ApiEnvelope<
  'groupUser',
  GroupMemberApiData
>

import { type GroupMemberId } from '@/models/groupmember.model'

/**
 * The shape of the data that comes from the API.
 */
export type GroupMemberApiData = {
  /**
   * The unique identifier for the group member.
   */
  id: GroupMemberId

  /**
   * The user associated with the group member.
   */
  user: UserApiData
}

/**
 * Represents a member within a group.
 */
export const groupMemberMapper = {
  /**
   * Creates a GroupMember instance from API response data.
   *
   * @param apiData - The raw group member data from the API.
   * @returns A new GroupMember instance.
   */
  fromApiData: (apiData: GroupMemberApiData): GroupMember => {
    const user = userMapper.fromApiData(apiData.user)

    return new GroupMember({ id: apiData.id, user })
  },
}
