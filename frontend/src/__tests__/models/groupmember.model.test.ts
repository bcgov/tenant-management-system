import { describe, expect, it } from 'vitest'

import { makeUser } from '@/__tests__/__factories__'

import { GroupMember, toGroupMemberId } from '@/models/groupmember.model'

describe('GroupMember model', () => {
  describe('constructor', () => {
    it('assigns properties', () => {
      const user = makeUser()

      const groupMember = new GroupMember({ id: toGroupMemberId('id'), user })

      expect(groupMember.id).toBe('id')
      expect(groupMember.user).toBe(user)
    })
  })
})
