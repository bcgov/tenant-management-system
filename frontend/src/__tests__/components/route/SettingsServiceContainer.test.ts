import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, within } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { makeService } from '@/__tests__/__factories__'

import SettingsServiceContainer from '@/components/route/SettingsServiceContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { DomainError } from '@/errors/domain/DomainError'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import vuetify from '@/plugins/vuetify'
import { useServiceStore } from '@/stores/useServiceStore'

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

const renderComponent = () =>
  render(SettingsServiceContainer, {
    global: { plugins: [vuetify] },
  })

describe('SettingsServiceContainer.vue', () => {
  let serviceStore: ReturnType<typeof useServiceStore>
  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())

    serviceStore = useServiceStore()
    serviceStore.fetchServices = vi.fn().mockResolvedValue(undefined)

    notificationMock = {
      messages: ref([]),
      dismiss: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
    }

    vi.mocked(useNotification).mockReturnValue(notificationMock)
  })

  describe('initialization', () => {
    it('shows a loading state until fetchServices resolves', async () => {
      let resolveFetch!: () => void

      serviceStore.fetchServices = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveFetch = resolve
          }),
      )

      renderComponent()

      expect(
        screen.queryByRole('heading', { name: 'Connected services' }),
      ).not.toBeInTheDocument()

      resolveFetch()

      expect(
        await screen.findByRole('heading', { name: 'Connected services' }),
      ).toBeVisible()
    })

    it('shows an error notification when fetchServices fails', async () => {
      serviceStore.fetchServices = vi
        .fn()
        .mockRejectedValue(new Error('message'))

      renderComponent()

      await screen.findByRole('heading', { name: 'Connected services' })

      expect(notificationMock.error).toHaveBeenCalledWith(
        'Failed to load service data',
      )
    })
  })

  describe('empty state', () => {
    it('shows the no-services message and add button', async () => {
      serviceStore.services = []

      renderComponent()

      expect(await screen.findByText('No connected services yet')).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Add connected service' }),
      ).toBeVisible()
      expect(screen.queryByLabelText('Search')).not.toBeInTheDocument()
    })
  })

  describe('populated table', () => {
    it('renders each service and a search field', async () => {
      serviceStore.services = [
        makeService({ displayName: 'displayName1' }),
        makeService({ displayName: 'displayName2' }),
      ]

      renderComponent()

      const table = await screen.findByRole('table')

      expect(within(table).getByText('displayName1')).toBeVisible()
      expect(within(table).getByText('displayName2')).toBeVisible()
      expect(screen.getByLabelText('Search')).toBeVisible()
    })
  })

  describe('search', () => {
    it('filters the table and shows a message when nothing matches', async () => {
      const user = userEvent.setup()
      serviceStore.services = [makeService({ displayName: 'displayName' })]

      renderComponent()

      const searchInput = await screen.findByLabelText('Search')

      await user.type(searchInput, 'nonexistent')

      expect(await screen.findByText('No matching services')).toBeVisible()
      expect(screen.queryByText('displayName')).not.toBeInTheDocument()
    })

    it('clears the search when the clear button is clicked', async () => {
      const user = userEvent.setup()
      serviceStore.services = [makeService({ displayName: 'displayName' })]

      renderComponent()

      const searchInput = await screen.findByLabelText('Search')
      await user.type(searchInput, 'nonexistent')

      expect(await screen.findByText('No matching services')).toBeVisible()

      await user.click(screen.getByRole('button', { name: 'Clear search' }))

      expect(screen.queryByText('No matching services')).not.toBeInTheDocument()
      expect(searchInput).toHaveValue('')
      expect(searchInput).toHaveFocus()
    })
  })

  describe('adding services', () => {
    it('shows the service form when Add is clicked', async () => {
      const user = userEvent.setup()
      serviceStore.services = [makeService({ displayName: 'displayName' })]

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Add connected service' }),
      )

      expect(
        screen.getByRole('heading', { name: '1. Add a connected service' }),
      ).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Create connected service' }),
      ).toBeVisible()
      expect(screen.getByRole('button', { name: 'Add role' })).toBeVisible()
    })

    it('does not submit an invalid form', async () => {
      const user = userEvent.setup()
      serviceStore.createService = vi.fn()

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Add connected service' }),
      )
      await user.click(
        screen.getByRole('button', { name: 'Create connected service' }),
      )

      expect(serviceStore.createService).not.toHaveBeenCalled()
    })

    it('creates a service and returns to the table on success', async () => {
      const user = userEvent.setup()
      serviceStore.createService = vi.fn().mockResolvedValue(undefined)
      serviceStore.services = [makeService({ displayName: 'Existing Service' })]

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Add connected service' }),
      )

      await user.type(
        screen.getByRole('textbox', { name: /^Name/ }),
        'new-service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Display name/ }),
        'New Service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Description/ }),
        'Test service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Client identifier/ }),
        'test-client',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Landing page URL/ }),
        'https://example.com',
      )

      await user.click(screen.getByRole('button', { name: 'Add role' }))

      await user.type(
        screen.getByRole('textbox', { name: /^Role name/ }),
        'Viewer',
      )
      await user.type(
        screen.getAllByRole('textbox', { name: /^Description/ })[1],
        'View access',
      )
      await user.click(screen.getByRole('checkbox', { name: 'IDIR' }))

      await user.click(
        screen.getByRole('button', { name: 'Create connected service' }),
      )

      await waitFor(() => {
        expect(serviceStore.createService).toHaveBeenCalledWith({
          clientIdentifier: 'test-client',
          description: 'Test service',
          displayName: 'New Service',
          landingPageUrl: 'https://example.com',
          name: 'new-service',
          roles: [
            {
              description: 'View access',
              identityProviders: ['idir'],
              name: 'Viewer',
            },
          ],
        })
      })

      expect(notificationMock.success).not.toHaveBeenCalled()
      expect(
        await screen.findByRole('button', { name: 'Add connected service' }),
      ).toBeVisible()
    })

    it('shows a duplicate-name validation error', async () => {
      const user = userEvent.setup()
      serviceStore.createService = vi
        .fn()
        .mockRejectedValue(new DuplicateEntityError())

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Add connected service' }),
      )

      await user.type(
        screen.getByRole('textbox', { name: /^Name/ }),
        'duplicate',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Display name/ }),
        'Duplicate Service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Description/ }),
        'Test service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Client identifier/ }),
        'test-client',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Landing page URL/ }),
        'https://example.com',
      )

      await user.click(screen.getByRole('button', { name: 'Add role' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Role name/ }),
        'Viewer',
      )
      await user.type(
        screen.getAllByRole('textbox', { name: /^Description/ })[1],
        'View access',
      )
      await user.click(screen.getByRole('checkbox', { name: 'IDIR' }))

      await user.click(
        screen.getByRole('button', { name: 'Create connected service' }),
      )

      expect(await screen.findByText('Name must be unique')).toBeVisible()
      expect(notificationMock.error).not.toHaveBeenCalled()
    })

    it('clears the duplicate-name error when the name changes', async () => {
      const user = userEvent.setup()
      serviceStore.createService = vi
        .fn()
        .mockRejectedValue(new DuplicateEntityError())

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Add connected service' }),
      )

      const nameInput = screen.getByRole('textbox', { name: /^Name/ })

      await user.type(nameInput, 'duplicate')
      await user.type(
        screen.getByRole('textbox', { name: /^Display name/ }),
        'Duplicate Service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Description/ }),
        'Test service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Client identifier/ }),
        'test-client',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Landing page URL/ }),
        'https://example.com',
      )

      await user.click(screen.getByRole('button', { name: 'Add role' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Role name/ }),
        'Viewer',
      )
      await user.type(
        screen.getAllByRole('textbox', { name: /^Description/ })[1],
        'View access',
      )
      await user.click(screen.getByRole('checkbox', { name: 'IDIR' }))

      await user.click(
        screen.getByRole('button', { name: 'Create connected service' }),
      )

      expect(await screen.findByText('Name must be unique')).toBeVisible()

      await user.clear(nameInput)
      await user.type(nameInput, 'unique-name')

      await waitFor(() => {
        expect(
          screen.queryByText('Name must be unique'),
        ).not.toBeInTheDocument()
      })
    })

    it('shows the API user message for a DomainError', async () => {
      const user = userEvent.setup()
      serviceStore.createService = vi
        .fn()
        .mockRejectedValue(new DomainError('message', 'userMessage'))

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Add connected service' }),
      )

      await user.type(
        screen.getByRole('textbox', { name: /^Name/ }),
        'new-service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Display name/ }),
        'New Service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Description/ }),
        'Test service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Client identifier/ }),
        'test-client',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Landing page URL/ }),
        'https://example.com',
      )

      await user.click(screen.getByRole('button', { name: 'Add role' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Role name/ }),
        'Viewer',
      )
      await user.type(
        screen.getAllByRole('textbox', { name: /^Description/ })[1],
        'View access',
      )
      await user.click(screen.getByRole('checkbox', { name: 'IDIR' }))

      await user.click(
        screen.getByRole('button', { name: 'Create connected service' }),
      )

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith('userMessage')
      })
    })

    it('shows a generic error notification for an unexpected error', async () => {
      const user = userEvent.setup()
      serviceStore.createService = vi
        .fn()
        .mockRejectedValue(new Error('message'))

      renderComponent()

      await user.click(
        await screen.findByRole('button', { name: 'Add connected service' }),
      )

      await user.type(
        screen.getByRole('textbox', { name: /^Name/ }),
        'new-service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Display name/ }),
        'New Service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Description/ }),
        'Test service',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Client identifier/ }),
        'test-client',
      )
      await user.type(
        screen.getByRole('textbox', { name: /^Landing page URL/ }),
        'https://example.com',
      )

      await user.click(screen.getByRole('button', { name: 'Add role' }))
      await user.type(
        screen.getByRole('textbox', { name: /^Role name/ }),
        'Viewer',
      )
      await user.type(
        screen.getAllByRole('textbox', { name: /^Description/ })[1],
        'View access',
      )
      await user.click(screen.getByRole('checkbox', { name: 'IDIR' }))

      await user.click(
        screen.getByRole('button', { name: 'Create connected service' }),
      )

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to create service',
        )
      })
    })
  })
})
