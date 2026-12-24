<script setup lang="ts">
import { computed, ref } from 'vue'

import GroupHeader from '@/components/group/GroupHeader.vue'
import LoadingWrapper from '@/components/ui/LoadingWrapper.vue'
import { useNotification } from '@/composables/useNotification'
import { DomainError } from '@/errors/domain/DomainError'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import { ServerError } from '@/errors/domain/ServerError'
import { type GroupDetailFields, type GroupId } from '@/models/group.model'
import { type TenantId } from '@/models/tenant.model'
import { useGroupStore } from '@/stores/useGroupStore'
import { useTenantStore } from '@/stores/useTenantStore'
import { ROLES } from '@/utils/constants'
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

// --- Component State ---------------------------------------------------------

const dialogVisible = ref(false)

const isDuplicateName = ref(false)

// --- Computed Values ---------------------------------------------------------

const enabledRolesCount = computed(() =>
  groupStore.groupServices.reduce(
    (sum, service) => sum + service.enabledRolesCount,
    0,
  ),
)

const enabledServiceCount = computed(
  () =>
    groupStore.groupServices.filter((service) => service.hasEnabledRoles)
      .length,
)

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

const dialogClose = () => {
  dialogVisible.value = false
  isDuplicateName.value = false
}

const handleGroupEdit = async (groupDetails: GroupDetailFields) => {
  try {
    await groupStore.updateGroupDetails(tenantId, groupId, groupDetails)
    dialogClose()
  } catch (error: unknown) {
    if (error instanceof DuplicateEntityError) {
      // If the API says that this name exists already, then show the name
      // duplicated validation error.
      isDuplicateName.value = true
    } else if (error instanceof DomainError && error.userMessage) {
      notification.error(error.userMessage)
    } else if (error instanceof ServerError) {
      notification.error(error.userMessage ?? 'Failed to update the group')
    } else {
      notification.error('Failed to update the group')
    }
  }
}

// --- Component Lifecycle -----------------------------------------------------

const initialized = ref(false)

// Use an async function, and do not await since that would block rendering
// until the fetch resolves. This way setup() can complete synchronously while
// the fetch is happening, the component mounts immediately, and LoadingWrapper
// shows a spinner if needed. In the future use <Suspense> once it is no longer
// experimental.
const init = async () => {
  const [groupResult, groupServicesResult] = await Promise.allSettled([
    groupStore.fetchGroup(tenantId, groupId),
    groupStore.fetchGroupServices(tenantId, groupId),
  ])

  if (groupResult.status === 'rejected') {
    notification.error('Failed to load group')
  }

  if (groupServicesResult.status === 'rejected') {
    notification.error('Failed to load group services')
  }

  initialized.value = true
}

// Sonar will complain (S7785) about top-level await because it doesn't
// understand that this is a Vue component. Ignore it until <Suspense> is used.
init() // NOSONAR
</script>

<template>
  <LoadingWrapper :loading="!initialized" loading-message="Loading group...">
    <GroupHeader
      v-model:dialog-visible="dialogVisible"
      :enabled-roles-count="enabledRolesCount"
      :enabled-service-count="enabledServiceCount"
      :group="group"
      :is-duplicate-name="isDuplicateName"
      :is-user-admin="isUserAdmin"
      :tenant="tenant"
      @clear-duplicate-error="isDuplicateName = false"
      @submit="handleGroupEdit"
    />
    <router-view />
  </LoadingWrapper>
</template>
