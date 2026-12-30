import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { useRoute } from 'vue-router'

import {
  makeGroup,
  makeGroupMember,
  makeTenant,
} from '@/__tests__/__factories__'

import GroupHeader from '@/components/group/GroupHeader.vue'
import vuetify from '@/plugins/vuetify'

vi.mock('vue-router', () => ({
  useRoute: vi.fn(),
}))
const mockedUseRoute = vi.mocked(useRoute)

const createRoute = (path = '/current-path'): ReturnType<typeof useRoute> => {
  return reactive({ path }) as ReturnType<typeof useRoute>
}

const renderComponent = (
  props: Partial<InstanceType<typeof GroupHeader>['$props']> = {},
) =>
  render(GroupHeader, {
    global: { plugins: [vuetify] },
    props: {
      enabledRolesCount: 0,
      enabledServiceCount: 0,
      group: makeGroup(),
      isDuplicateName: false,
      isUserAdmin: false,
      tenant: makeTenant(),
      ...props,
    },
  })

describe('GroupHeader', () => {
  beforeEach(() => {
    mockedUseRoute.mockReturnValue(createRoute())
  })

  describe('header', () => {
    it('renders the group name', () => {
      const group = makeGroup({ name: 'groupName' })

      renderComponent({ group })

      expect(screen.getByText('groupName')).toBeInTheDocument()
    })

    it('renders the tenant name', () => {
      const tenant = makeTenant({ name: 'tenantName' })

      renderComponent({ tenant })

      expect(screen.getByText('Tenant: tenantName')).toBeInTheDocument()
    })
  })

  describe('header details', () => {
    it('starts collapsed', () => {
      renderComponent()

      expect(
        screen.getByRole('button', { name: 'Expand group details' }),
      ).toHaveAttribute('aria-expanded', 'false')
      expect(
        screen.queryByRole('button', { name: 'Collapse group details' }),
      ).not.toBeInTheDocument()
    })

    it('expands after click', async () => {
      const user = userEvent.setup()

      renderComponent()
      await user.click(
        screen.getByRole('button', { name: 'Expand group details' }),
      )

      expect(
        screen.queryByRole('button', { name: 'Expand group details' }),
      ).not.toBeInTheDocument()
      expect(
        await screen.findByRole('button', { name: 'Collapse group details' }),
      ).toBeInTheDocument()
    })
  })

  describe('group description', () => {
    it('does not show by default', () => {
      const group = makeGroup({ description: 'groupDescription' })

      renderComponent({ group })

      expect(screen.queryByText('groupDescription')).not.toBeInTheDocument()
    })

    it('shows when the toggle button is clicked', async () => {
      const group = makeGroup({ description: 'groupDescription' })
      const user = userEvent.setup()

      renderComponent({ group })
      await user.click(
        screen.getByRole('button', { name: 'Expand group details' }),
      )

      expect(await screen.findByText('groupDescription')).toBeInTheDocument()
    })

    it('shows when the toggle button is activated via keyboard', async () => {
      const group = makeGroup({ description: 'groupDescription' })
      const user = userEvent.setup()

      renderComponent({ group })
      screen.getByRole('button', { name: 'Expand group details' }).focus()
      await user.keyboard('{Enter}')

      expect(await screen.findByText('groupDescription')).toBeInTheDocument()
    })

    it('hides when the toggle button is clicked again', async () => {
      const group = makeGroup({ description: 'groupDescription' })
      const user = userEvent.setup()

      renderComponent({ group })
      const toggle = screen.getByRole('button', {
        name: 'Expand group details',
      })
      await user.click(toggle)
      await screen.findByText('groupDescription')
      await user.click(toggle)

      expect(screen.queryByText('groupDescription')).not.toBeInTheDocument()
    })

    it('also shows detail when clicking the group name in the header', async () => {
      const group = makeGroup({
        description: 'groupDescription',
        name: 'groupName',
      })
      const user = userEvent.setup()

      renderComponent({ group })
      await user.click(screen.getByText('groupName'))

      expect(await screen.findByText('groupDescription')).toBeInTheDocument()
    })
  })

  describe('detail fields', () => {
    it('renders the created date', async () => {
      const group = makeGroup({ createdDate: 'createdDate' })
      const user = userEvent.setup()

      renderComponent({ group })

      expect(screen.queryByText('createdDate')).not.toBeInTheDocument()

      await user.click(
        screen.getByRole('button', { name: 'Expand group details' }),
      )

      expect(await screen.findByText('createdDate')).toBeInTheDocument()
    })

    it('renders who created the group', async () => {
      const group = makeGroup({ createdBy: 'createdBy' })
      const user = userEvent.setup()

      renderComponent({ group })

      expect(screen.queryByText('createdBy')).not.toBeInTheDocument()

      await user.click(
        screen.getByRole('button', { name: 'Expand group details' }),
      )

      expect(await screen.findByText('createdBy')).toBeInTheDocument()
    })

    it('renders member count', async () => {
      const group = makeGroup({
        members: [makeGroupMember(), makeGroupMember(), makeGroupMember()],
      })
      const user = userEvent.setup()

      renderComponent({ group })

      expect(screen.queryByText('3')).not.toBeInTheDocument()

      await user.click(
        screen.getByRole('button', { name: 'Expand group details' }),
      )

      expect(await screen.findByText('3')).toBeInTheDocument()
    })

    it('renders enabled roles count', async () => {
      const user = userEvent.setup()

      renderComponent({ enabledRolesCount: 4 })

      expect(screen.queryByText('4')).not.toBeInTheDocument()

      await user.click(
        screen.getByRole('button', { name: 'Expand group details' }),
      )

      expect(await screen.findByText('4')).toBeInTheDocument()
    })

    it('renders enabled service count', async () => {
      const user = userEvent.setup()

      renderComponent({ enabledServiceCount: 5 })

      expect(screen.queryByText('5')).not.toBeInTheDocument()

      await user.click(
        screen.getByRole('button', { name: 'Expand group details' }),
      )

      expect(await screen.findByText('5')).toBeInTheDocument()
    })
  })

  describe('route watcher', () => {
    it('collapses detail when route changes', async () => {
      const group = makeGroup({ description: 'groupDescription' })
      const route = createRoute('/initial-path')
      mockedUseRoute.mockReturnValue(route)
      const user = userEvent.setup()

      renderComponent({ group })
      const toggle = screen.getByRole('button', {
        name: 'Expand group details',
      })
      await user.click(toggle)
      await screen.findByText('groupDescription')

      route.path = '/new-path'

      await waitFor(() =>
        expect(toggle).toHaveAttribute('aria-expanded', 'false'),
      )
      expect(screen.queryByText('groupDescription')).not.toBeInTheDocument()
    })
  })

  describe('edit details button', () => {
    it('is shown for admins', () => {
      renderComponent({ isUserAdmin: true })

      expect(
        screen.getByRole('button', { name: 'Edit group details' }),
      ).toBeInTheDocument()
    })

    it('is hidden for non-admins', () => {
      renderComponent({ isUserAdmin: false })

      expect(
        screen.queryByRole('button', { name: 'Edit group details' }),
      ).not.toBeInTheDocument()
    })

    it('dialog is not opened before clicked', async () => {
      renderComponent()

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('opens dialog when clicked', async () => {
      const user = userEvent.setup()

      renderComponent({ isUserAdmin: true })
      await user.click(
        screen.getByRole('button', { name: 'Edit group details' }),
      )

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    })

    it('closes the dialog when Cancel is clicked', async () => {
      const user = userEvent.setup()

      renderComponent({ isUserAdmin: true })
      await user.click(
        screen.getByRole('button', { name: 'Edit group details' }),
      )

      expect(await screen.findByRole('dialog')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      await waitFor(() => {
        expect(
          screen.getByRole('heading', {
            name: 'Edit group details',
            hidden: true,
          }),
        ).not.toBeVisible()
      })
    })

    it('emits submit when the dialog is submitted', async () => {
      const user = userEvent.setup()
      const group = makeGroup({ name: 'groupName' })

      const { emitted } = renderComponent({ group, isUserAdmin: true })

      await user.click(
        screen.getByRole('button', { name: 'Edit group details' }),
      )
      await user.clear(screen.getByRole('textbox', { name: /^Group name/ }))
      await user.type(
        screen.getByRole('textbox', { name: /^Group name/ }),
        'groupNameNew',
      )
      await user.click(screen.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => {
        expect(emitted().submit).toEqual([
          [{ name: 'groupNameNew', description: group.description }],
        ])
      })
    })
  })
})
