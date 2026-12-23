import { describe, expect, it } from 'vitest'

import { makeUserApiData } from '@/__tests__/__factories__'

import {
  type GroupMemberApiData,
  groupMemberMapper,
} from '@/mappers/groupmember.mapper'
import { userMapper } from '@/mappers/user.mapper'
import { GroupMember, toGroupMemberId } from '@/models/groupmember.model'

describe('GroupMember mapper', () => {
  describe('fromApiData', () => {
    it('creates instance', () => {
      const userApiData = makeUserApiData()
      const user = userMapper.fromApiData(userApiData)
      const apiData: GroupMemberApiData = {
        id: toGroupMemberId('id'),
        user: userApiData,
      }

      const groupMember = groupMemberMapper.fromApiData(apiData)

      expect(groupMember).toBeInstanceOf(GroupMember)
      expect(groupMember.id).toBe('id')
      expect(groupMember.user).toEqual(user)
    })
  })
})
