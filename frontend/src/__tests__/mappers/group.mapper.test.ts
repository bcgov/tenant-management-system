import { describe, expect, it } from 'vitest'

import {
  makeGroupServiceApiData,
  makeGroupMemberApiData,
} from '@/__tests__/__factories__'

import { type GroupApiData, groupMapper } from '@/mappers/group.mapper'
import { Group, toGroupId } from '@/models/group.model'
import { groupMemberMapper } from '@/mappers/groupmember.mapper'
import { groupServiceMapper } from '@/mappers/groupservice.mapper'

describe('Group mapper', () => {
  describe('fromApiData', () => {
    it('creates instance', () => {
      const groupServiceApiData = makeGroupServiceApiData()
      const groupService = groupServiceMapper.fromApiData(groupServiceApiData)
      const groupMemberApiData = makeGroupMemberApiData()
      const groupMember = groupMemberMapper.fromApiData(groupMemberApiData)
      const apiData: GroupApiData = {
        createdBy: 'createdBy',
        createdDateTime: 'createdDateTime',
        description: 'description',
        id: toGroupId('id'),
        users: [groupMemberApiData],
        name: 'name',
        sharedServices: [groupServiceApiData],
      }

      const group = groupMapper.fromApiData(apiData)

      expect(group).toBeInstanceOf(Group)
      expect(group.createdBy).toBe('createdBy')
      expect(group.createdDate).toBe('createdDateTime')
      expect(group.description).toBe('description')
      expect(group.members).toHaveLength(1)
      expect(group.members[0]).toEqual(groupMember)
      expect(group.id).toBe('id')
      expect(group.name).toBe('name')
      expect(group.services).toHaveLength(1)
      expect(group.services[0]).toEqual(groupService)
    })

    it('handles created by display name', () => {
      const apiData: GroupApiData = {
        createdBy: 'createdBy',
        createdByDisplayName: 'createdByDisplayName',
        createdDateTime: 'createdDateTime',
        description: 'description',
        id: toGroupId('id'),
        users: [makeGroupMemberApiData()],
        name: 'name',
        sharedServices: [makeGroupServiceApiData()],
      }

      const group = groupMapper.fromApiData(apiData)

      expect(group).toBeInstanceOf(Group)
      expect(group.createdBy).toBe('createdByDisplayName')
    })

    it('handles missing members', () => {
      const apiData: GroupApiData = {
        createdBy: 'createdBy',
        createdDateTime: 'createdDateTime',
        description: 'description',
        id: toGroupId('id'),
        users: [],
        name: 'name',
      }

      const group = groupMapper.fromApiData(apiData)

      expect(group).toBeInstanceOf(Group)
      expect(group.members).toEqual([])
    })
  })
})
