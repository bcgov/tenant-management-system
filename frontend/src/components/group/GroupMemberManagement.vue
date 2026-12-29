<script setup lang="ts">
import { mdiPlus } from '@mdi/js'
import { computed, ref } from 'vue'

import GroupMemberSearch from '@/components/group/GroupMemberSearch.vue'
import GroupMemberTable from '@/components/group/GroupMemberTable.vue'
import ButtonPrimary from '@/components/ui/ButtonPrimary.vue'
import ButtonSecondary from '@/components/ui/ButtonSecondary.vue'
import { type Group } from '@/models/group.model'
import { GroupMember, type GroupMemberId } from '@/models/groupmember.model'
import { type Tenant } from '@/models/tenant.model'
import { type User } from '@/models/user.model'
import { type IdirSearchType, ROLES } from '@/utils/constants'
import { currentUserHasRole } from '@/utils/permissions'

// --- Component Interface -----------------------------------------------------

const { group, loadingSearch, searchResults, tenant } = defineProps<{
  group: Group
  loadingSearch: boolean
  searchResults: User[] | null
  tenant: Tenant
}>()

const emit = defineEmits<{
  add: [User]
  cancel: []
  'clear-search': []
  delete: [groupMemberId: GroupMemberId]
  search: [idirSearchType: IdirSearchType, searchText: string]
}>()

// --- Component State ---------------------------------------------------------

const selectedMember = ref<User | null>(null)

const showSearch = ref(false)

// --- Computed Values ---------------------------------------------------------

const isUserAdmin = computed(() => {
  // A tenant owner, by default, is also a user admin - even if they don't have
  // the USER_ADMIN role.
  return (
    currentUserHasRole(tenant, ROLES.TENANT_OWNER.value) ||
    currentUserHasRole(tenant, ROLES.USER_ADMIN.value)
  )
})

// --- Component Methods -------------------------------------------------------

const handleAddMember = () => {
  // Guard clause - this should never happen because the add button is disabled
  // until a member is selected.
  if (!selectedMember.value) {
    return
  }

  emit('add', selectedMember.value)
  toggleSearch()
}

const handleCancel = () => {
  emit('cancel')
  toggleSearch()
}

const handleClearSearch = () => {
  emit('clear-search')
}

const handleMemberSelected = (member: User | null) => {
  selectedMember.value = member
}

const handleRemoveMember = (member: GroupMember) => {
  emit('delete', member.id)
}

const handleSearch = (searchType: IdirSearchType, searchText: string) => {
  emit('search', searchType, searchText)
}

const toggleSearch = () => {
  showSearch.value = !showSearch.value
}
</script>

<template>
  <h1>Group members</h1>

  <GroupMemberTable
    :is-user-admin="isUserAdmin"
    :members="group.members"
    @add-member="toggleSearch"
    @remove-member="handleRemoveMember"
  />

  <ButtonPrimary
    v-if="isUserAdmin && !showSearch && group?.members?.length > 0"
    :prepend-icon="mdiPlus"
    class="mt-12"
    text="Add member to group"
    @click="toggleSearch"
  />

  <v-expand-transition>
    <div v-if="showSearch">
      <v-divider class="my-12" />

      <h4 class="mb-4">Add a member to this group</h4>

      <p class="mb-2 mt-0">
        <strong>Note:</strong> Adding a member to a group also adds them to this
        tenant as a service user.
      </p>

      <p class="mb-2 mt-8">
        1. Search for a member based on the selection criteria below:
      </p>

      <GroupMemberSearch
        :current-members="group.members"
        :loading="loadingSearch"
        :search-results="searchResults"
        :tenant="tenant"
        @clear-search="handleClearSearch"
        @search="handleSearch"
        @select="handleMemberSelected"
      />

      <v-row class="mt-8">
        <v-col :cols="12" class="d-flex justify-start">
          <ButtonSecondary class="me-4" text="Cancel" @click="handleCancel" />

          <ButtonPrimary
            :disabled="!selectedMember"
            text="Add member"
            @click="handleAddMember"
          />
        </v-col>
      </v-row>
    </div>
  </v-expand-transition>
</template>
