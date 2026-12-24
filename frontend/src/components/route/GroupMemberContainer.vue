<script setup lang="ts">
import { computed, ref } from 'vue'

import GroupMemberManagement from '@/components/group/GroupMemberManagement.vue'
import { useNotification } from '@/composables/useNotification'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import { type GroupId } from '@/models/group.model'
import { type GroupMemberId } from '@/models/groupmember.model'
import { type TenantId } from '@/models/tenant.model'
import { User } from '@/models/user.model'
import { useGroupStore } from '@/stores/useGroupStore'
import { useTenantStore } from '@/stores/useTenantStore'
import { useUserSearchStore } from '@/stores/useUserSearchStore'
import { type IdirSearchType, ROLES } from '@/utils/constants'
import { currentUserHasRole } from '@/utils/permissions'

// --- Component Interface -----------------------------------------------------

const { groupId, tenantId } = defineProps<{
  groupId: GroupId
  tenantId: TenantId
}>()

// --- Store and Composable Setup ----------------------------------------------

const groupStore = useGroupStore()
const notification = useNotification()
const tenantStore = useTenantStore()
const userSearchStore = useUserSearchStore()

// --- Component State ---------------------------------------------------------

const isLoadingSearch = ref(false)
const searchResults = ref<User[] | null>(null)

// --- Computed Values ---------------------------------------------------------

const group = computed(() => {
  const group = groupStore.getGroup(groupId)
  if (!group) {
    throw new Error(`Group ${groupId} not found`)
  }

  return group
})

const isUserAdmin = computed(() => {
  // A tenant owner, by default, is also a user admin - even if they don't have
  // the USER_ADMIN role.
  return (
    currentUserHasRole(tenant.value, ROLES.TENANT_OWNER.value) ||
    currentUserHasRole(tenant.value, ROLES.USER_ADMIN.value)
  )
})

const tenant = computed(() => {
  const tenant = tenantStore.getTenant(tenantId)
  if (!tenant) {
    throw new Error(`Tenant ${tenantId} not found`)
  }

  return tenant
})

// --- Component Methods -------------------------------------------------------

const handleAddMember = async (user: User) => {
  try {
    await groupStore.addGroupMember(tenantId, groupId, user)
    searchResults.value = null
    notification.success('Member added to group and tenant as a service user')
  } catch (error) {
    if (error instanceof DuplicateEntityError) {
      notification.error(
        `Cannot add member "${user.ssoUser.displayName}": already a member ` +
          `in this group`,
      )
      searchResults.value = null
    } else {
      notification.error('Failed to add member to group')
    }
  }
}

const handleClearSearch = () => {
  searchResults.value = null
}

const handleDeleteMember = async (groupMemberId: GroupMemberId) => {
  try {
    await groupStore.removeGroupMember(tenantId, groupId, groupMemberId)
    notification.success('Member removed')
  } catch {
    notification.error('Failed to remove member from group')
  }
}

const handleMemberSearch = async (
  searchType: IdirSearchType,
  searchText: string,
) => {
  isLoadingSearch.value = true

  try {
    searchResults.value = await userSearchStore.searchUsers(
      searchType,
      searchText,
    )
  } catch {
    notification.error('Member search failed')
    searchResults.value = null
  } finally {
    isLoadingSearch.value = false
  }
}
</script>

<template>
  <v-container class="px-10">
    <GroupMemberManagement
      :group="group"
      :is-user-admin="isUserAdmin"
      :loading-search="isLoadingSearch"
      :search-results="searchResults"
      :tenant="tenant"
      @add="handleAddMember"
      @cancel="searchResults = null"
      @clear-search="handleClearSearch"
      @delete="handleDeleteMember"
      @search="handleMemberSearch"
    />
  </v-container>
</template>
