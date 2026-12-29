import { User } from '@/models/user.model'

export type GroupMemberId = string & { readonly __brand: 'GroupMemberId' }
export const toGroupMemberId = (id: string): GroupMemberId =>
  id as GroupMemberId

/**
 * Configuration options required to instantiate a GroupMember.
 */
export type GroupMemberConfig = {
  id: GroupMemberId
  user: User
}

/**
 * Represents a member within a group.
 */
export class GroupMember {
  /**
   * The unique identifier for the group member.
   */
  id: GroupMemberId

  /**
   * The user associated with the group member.
   */
  user: User

  /**
   * Creates a new GroupMember instance.
   *
   * @param config - The configuration properties for the group member.
   * @returns A new GroupMember instance.
   */
  constructor(config: GroupMemberConfig) {
    this.id = config.id
    this.user = config.user
  }
}
