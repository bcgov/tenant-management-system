import { describe, expect, it } from 'vitest'

import { makeGroupService, makeGroupMember } from '@/__tests__/__factories__'

import { Group, toGroupId } from '@/models/group.model'

describe('Group model', () => {
  describe('constructor', () => {
    it('assigns properties', () => {
      const services = [makeGroupService()]
      const members = [makeGroupMember()]

      const group = new Group({
        createdBy: 'createdBy',
        createdDate: 'createdDate',
        description: 'description',
        id: toGroupId('id'),
        members,
        name: 'name',
        services,
      })

      expect(group.createdBy).toBe('createdBy')
      expect(group.createdDate).toBe('createdDate')
      expect(group.description).toBe('description')
      expect(group.id).toBe('id')
      expect(group.members).toBe(members)
      expect(group.name).toBe('name')
      expect(group.services).toBe(services)
    })

    it('handles empty group users', () => {
      const group = new Group({
        createdBy: 'createdBy',
        createdDate: 'createdDate',
        description: 'description',
        id: toGroupId('id'),
        members: [],
        name: 'name',
        services: [],
      })

      expect(group.members).toEqual([])
    })
  })
})
