import { GroupMember } from '@/models/groupmember.model'
import { GroupService } from '@/models/groupservice.model'

export type GroupId = string & { readonly __brand: 'GroupId' }
export const toGroupId = (id: string): GroupId => id as GroupId

/**
 * Utility type that represents the subset of Group properties used in the form
 * that edits these fields.
 */
export type GroupDetailFields = Pick<Group, 'description' | 'name'>

/**
 * Configuration options required to instantiate a Service.
 */
export type GroupConfig = {
  createdBy: string
  createdDate: string
  description: string
  id: GroupId
  members: GroupMember[]
  name: string
  services: GroupService[]
}

/**
 * Represents a group in the system.
 */
export class Group {
  /**
   * The identity of who created the group.
   */
  createdBy: string

  /**
   * The ISO8601 date string (YYYY-MM-DD) for when the group was created.
   *
   * Note: This is mapped from 'createdDateTime' in the API.
   */
  createdDate: string

  /**
   * The description of the group.
   */
  description: string

  /**
   * The array of group members associated with this group.
   */
  members: GroupMember[]

  /**
   * The unique identifier for the group.
   */
  id: GroupId

  /**
   * The name of the group.
   */
  name: string

  /**
   * The array of group services associated with this group.
   */
  services: GroupService[]

  /**
   * Creates a new Group instance.
   *
   * @param config - The configuration properties for the group.
   * @returns A new Group instance.
   */
  constructor(config: GroupConfig) {
    this.createdBy = config.createdBy
    this.createdDate = config.createdDate
    this.description = config.description
    this.id = config.id
    this.members = config.members
    this.name = config.name
    this.services = config.services
  }
}
