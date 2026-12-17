<script setup lang="ts">
import {
  mdiAccountCircleOutline,
  mdiClose,
  mdiDeleteOutline,
  mdiDotsVertical,
  mdiMagnify,
  mdiPencilOutline,
} from '@mdi/js'
import { computed, ref } from 'vue'

import TenantUserRoleDialog from '@/components/tenant/TenantUserRoleDialog.vue'
import SimpleDialog from '@/components/ui/SimpleDialog.vue'
import { type Role, type RoleId } from '@/models/role.model'
import { type User, type UserId } from '@/models/user.model'
import { ROLES } from '@/utils/constants'
import { identityProviderToDisplay } from '@/utils/identityProvider'

// --- Component Interface -----------------------------------------------------

const { isUserAdmin, roles, users } = defineProps<{
  isUserAdmin: boolean
  roles: Role[]
  users: User[]
}>()

const emit = defineEmits<{
  'add-user': [user: User]
  'remove-role': [user: User, role: Role]
  'remove-user': [user: User]
  'roles-changed': [user: User, rolesToAdd: RoleId[], rolesToRemove: RoleId[]]
  'show-user-details': [userId: UserId]
}>()

// --- Component State ---------------------------------------------------------

const editRolesDialogVisible = ref(false)

const modifyingUser = ref<User | null>(null)

const removeRoleDialogVisible = ref(false)

const removeUserDialogVisible = ref(false)

// The tenant user role that is selected for removal.
const selectedRole = ref<Role | null>(null)

// The tenant user who is selected for an action like removal.
const selectedUser = ref<User | null>(null)

const userFilter = ref('')

const userFilterField = ref<{ focus: () => void } | null>(null)

// --- Computed Values ---------------------------------------------------------

const moreThanOneTenantOwner = computed(() => {
  return (
    users.filter((user) =>
      user.roles.some((role) => role.name === ROLES.TENANT_OWNER.value),
    ).length > 1
  )
})

// --- Component Methods -------------------------------------------------------

const canEditRoles = (): boolean => {
  return isUserAdmin
}

const canRemoveRole = (item: User, role: Role): boolean => {
  if (item.roles.length <= 1) {
    return false
  }

  if (!isUserAdmin) {
    return false
  }

  if (role.name !== ROLES.TENANT_OWNER.value) {
    return true
  }

  // For tenant owners, only allow role removal if there is more than one tenant
  // owner
  return moreThanOneTenantOwner.value
}

const canRemoveUser = (user: User): boolean => {
  if (!isUserAdmin) {
    return false
  }

  return (
    moreThanOneTenantOwner.value ||
    !user.roles.some((r: Role) => r.name === ROLES.TENANT_OWNER.value)
  )
}

const getRemoveRoleMessage = (user: User, role: Role) =>
  `Are you sure you want to remove the ${role.description} role from ` +
  `${user.getName()}?`

const handleRemoveRoleButtonClick = (action: string) => {
  // When the action is "remove" the selectedRole.value and selectedUser.value
  // should never be null, but the guard simplifies the event signature.
  if (action === 'remove' && selectedRole.value && selectedUser.value) {
    emit('remove-role', selectedUser.value, selectedRole.value)
  }

  // Clear the selected role and user for both "Remove" and "Cancel" choices.
  selectedRole.value = null
  selectedUser.value = null
}

const handleRemoveUserButtonClick = (action: string) => {
  // When the action is "remove" the selectedUser.value should never be null,
  // but the guard simplifies the event signature.
  if (action === 'remove' && selectedUser.value) {
    emit('remove-user', selectedUser.value)
  }

  // Clear the selected user for both "Remove User" and "Cancel" choices.
  selectedUser.value = null
}

const handleRolesChanged = (
  user: User,
  rolesToAdd: RoleId[],
  rolesToRemove: RoleId[],
) => {
  emit('roles-changed', user, rolesToAdd, rolesToRemove)
}

const handleShowUserDetails = (userId: UserId) => {
  emit('show-user-details', userId)
}

const handleUserFilterClear = () => {
  userFilter.value = ''
  userFilterField.value?.focus()
}

const showEditRolesDialog = (user: User) => {
  modifyingUser.value = user
  editRolesDialogVisible.value = true
}

const showRemoveRoleDialog = (user: User, role: Role) => {
  selectedRole.value = role
  selectedUser.value = user
  removeRoleDialogVisible.value = true
}

const showRemoveUserDialog = (user: User) => {
  selectedUser.value = user
  removeUserDialogVisible.value = true
}
</script>

<template>
  <v-row class="mb-6">
    <v-col cols="12" sm="4">
      <v-text-field
        ref="userFilterField"
        v-model="userFilter"
        :append-inner-icon="mdiMagnify"
        label="Search"
        variant="outlined"
        clearable
        hide-details
        single-line
      >
        <template #clear>
          <v-btn
            :icon="mdiClose"
            aria-label="Clear search"
            density="comfortable"
            size="small"
            variant="text"
            @click="handleUserFilterClear"
          />
        </template>
      </v-text-field>
    </v-col>
  </v-row>

  <v-data-table
    :header-props="{ class: 'bg-surface-light font-weight-bold' }"
    :headers="[
      {
        align: 'start',
        key: 'ssoUser.firstName',
        sortable: true,
        title: 'First name',
      },
      {
        align: 'start',
        key: 'ssoUser.lastName',
        sortable: true,
        title: 'Last name',
      },
      {
        align: 'start',
        key: 'ssoUser.email',
        sortable: true,
        title: 'Email',
      },
      {
        align: 'start',
        key: 'ssoUser.idpType',
        sortable: false,
        title: 'Identity provider',
      },
      {
        align: 'start',
        key: 'roles',
        sortable: false,
        title: 'Tenant roles',
      },
      {
        align: 'center',
        key: 'actions',
        sortable: false,
        title: 'Actions',
      },
    ]"
    :items="users"
    :search="userFilter"
    :sort-by="[{ key: 'ssoUser.firstName' }]"
    item-value="id"
    striped="even"
  >
    <template #no-data>
      <div class="my-8">
        <p class="mt-0">No users match your search criteria</p>
      </div>
    </template>

    <template #[`item.roles`]="{ item }">
      <div class="d-flex flex-wrap" style="gap: 8px; margin-block: 4px">
        <v-chip
          v-for="role in [...item.roles].sort((a, b) =>
            a.description.localeCompare(b.description),
          )"
          :key="role.id"
          :closable="canRemoveRole(item, role)"
          :close-label="`Remove role ${role.description} for ${item.getName()}`"
          :model-value="true"
          class="d-inline-flex align-center"
          color="primary"
          @click:close="showRemoveRoleDialog(item, role)"
          @update:model-value="() => {}"
        >
          {{ role.description }}
        </v-chip>
      </div>
    </template>

    <template #[`item.ssoUser.idpType`]="{ item }">
      {{ identityProviderToDisplay(item.ssoUser.idpType) }}
    </template>

    <template #[`item.actions`]="{ item }">
      <v-menu>
        <template #activator="{ props: activatorProps }">
          <v-btn
            :aria-label="`Open menu for ${item.getName()}`"
            :icon="mdiDotsVertical"
            variant="text"
            v-bind="activatorProps"
          ></v-btn>
        </template>

        <v-list>
          <v-list-item
            :aria-label="`Edit tenant roles for ${item.getName()}`"
            :disabled="!canEditRoles()"
            @click="showEditRolesDialog(item)"
          >
            <v-list-item-title>
              <v-icon :icon="mdiPencilOutline" />
              Edit tenant roles
            </v-list-item-title>
          </v-list-item>

          <v-tooltip
            :disabled="canRemoveUser(item)"
            location="top"
            text="You can't remove the last tenant owner"
          >
            <template #activator="{ props: tooltipProps }">
              <span v-bind="tooltipProps">
                <v-list-item
                  :aria-label="`Remove user ${item.getName()}`"
                  :disabled="!canRemoveUser(item)"
                  @click="showRemoveUserDialog(item)"
                >
                  <v-list-item-title>
                    <v-icon :icon="mdiDeleteOutline" />
                    Remove user
                  </v-list-item-title>
                </v-list-item>
              </span>
            </template>
          </v-tooltip>

          <v-list-item
            :aria-label="`View user details for ${item.getName()}`"
            @click="handleShowUserDetails(item.id)"
          >
            <v-list-item-title>
              <v-icon :icon="mdiAccountCircleOutline" />
              View user details
            </v-list-item-title>
          </v-list-item>
        </v-list>
      </v-menu>
    </template>
  </v-data-table>

  <TenantUserRoleDialog
    v-if="modifyingUser"
    v-model="editRolesDialogVisible"
    :is-sole-tenant-owner="
      !moreThanOneTenantOwner &&
      modifyingUser.roles.some((r) => r.name === ROLES.TENANT_OWNER.value)
    "
    :roles="roles"
    :user="modifyingUser"
    @roles-changed="handleRolesChanged"
  />

  <SimpleDialog
    v-if="selectedUser && selectedRole"
    v-model="removeRoleDialogVisible"
    :buttons="[
      { action: 'cancel', text: 'Cancel', type: 'secondary' as const },
      { action: 'remove', text: 'Remove role', type: 'primary' as const },
    ]"
    :message="getRemoveRoleMessage(selectedUser, selectedRole)"
    title="Confirm role removal"
    @button-click="handleRemoveRoleButtonClick"
  />

  <SimpleDialog
    v-model="removeUserDialogVisible"
    :buttons="[
      { action: 'cancel', text: 'Cancel', type: 'secondary' as const },
      { action: 'remove', text: 'Remove user', type: 'primary' as const },
    ]"
    message="This action will remove this user's tenant and group memberships.
      They will no longer have access to any systems using CSTAR."
    title="Confirm user removal"
    @button-click="handleRemoveUserButtonClick"
  />
</template>
