import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, within } from '@testing-library/vue'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { makeTenantRequest } from '@/__tests__/__factories__'

import SettingsTenantRequestContainer from '@/components/route/SettingsTenantRequestContainer.vue'
import { useNotification } from '@/composables/useNotification'
import { DomainError } from '@/errors/domain/DomainError'
import { DuplicateEntityError } from '@/errors/domain/DuplicateEntityError'
import vuetify from '@/plugins/vuetify'
import { useTenantRequestStore } from '@/stores/useTenantRequestStore'
import { TENANT_REQUEST_STATUS } from '@/utils/constants'

vi.mock('@/composables/useNotification', () => ({
  useNotification: vi.fn(),
}))

const renderComponent = () =>
  render(SettingsTenantRequestContainer, {
    global: { plugins: [vuetify] },
  })

describe('SettingsTenantRequestContainer.vue', () => {
  let tenantRequestStore: ReturnType<typeof useTenantRequestStore>
  let notificationMock: ReturnType<typeof useNotification>

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())

    tenantRequestStore = useTenantRequestStore()
    tenantRequestStore.fetchTenantRequests = vi
      .fn()
      .mockResolvedValue(undefined)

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
    it('shows a loading state until fetchTenantRequests resolves', async () => {
      let resolveFetch!: () => void

      tenantRequestStore.fetchTenantRequests = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveFetch = resolve
          }),
      )

      renderComponent()

      expect(
        screen.queryByRole('heading', { name: 'Tenant requests' }),
      ).not.toBeInTheDocument()

      resolveFetch()

      expect(
        await screen.findByRole('heading', { name: 'Tenant requests' }),
      ).toBeVisible()
    })

    it('shows an error notification when fetching fails', async () => {
      tenantRequestStore.fetchTenantRequests = vi
        .fn()
        .mockRejectedValue(new Error('message'))

      renderComponent()

      await screen.findByRole('heading', { name: 'Tenant requests' })

      expect(notificationMock.error).toHaveBeenCalledWith(
        'Failed to load tenant request data',
      )
    })
  })

  describe('empty state', () => {
    it('shows the no-requests message without a search field', async () => {
      tenantRequestStore.tenantRequests = []

      renderComponent()

      expect(await screen.findByText('No tenant requests yet')).toBeVisible()
      expect(screen.queryByLabelText('Search')).not.toBeInTheDocument()
    })
  })

  describe('populated table', () => {
    it('renders each tenant request', async () => {
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({ name: 'name1' }),
        makeTenantRequest({ name: 'name2' }),
      ]

      renderComponent()

      const table = await screen.findByRole('table')

      expect(within(table).getByText('name1')).toBeVisible()
      expect(within(table).getByText('name2')).toBeVisible()
      expect(screen.getByLabelText('Search')).toBeVisible()
    })
  })

  describe('status colors', () => {
    it.each([
      [TENANT_REQUEST_STATUS.APPROVED.value, 'success'],
      [TENANT_REQUEST_STATUS.NEW.value, 'info'],
      [TENANT_REQUEST_STATUS.REJECTED.value, 'error'],
      ['some-unexpected-status', 'warning'],
    ])('renders %s status with %s color', async (status, color) => {
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({ name: 'Alpha Tenant', status }),
      ]

      renderComponent()

      const chip = await screen.findByLabelText(`Status: ${status}`)

      expect(chip).toHaveClass(`text-${color}`)
    })
  })

  describe('search', () => {
    it('shows a message when the search has no matches', async () => {
      const user = userEvent.setup()
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({ name: 'tenantName' }),
      ]

      renderComponent()

      const searchInput = await screen.findByLabelText('Search')

      await user.type(searchInput, 'nonexistent')

      expect(
        await screen.findByText('No matching tenant requests'),
      ).toBeVisible()
      expect(screen.queryByText('tenantName')).not.toBeInTheDocument()
    })

    it('clears the search when the clear button is clicked', async () => {
      const user = userEvent.setup()
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({ name: 'tenantName' }),
      ]

      renderComponent()

      const searchInput = await screen.findByLabelText('Search')
      await user.type(searchInput, 'nonexistent')

      expect(
        await screen.findByText('No matching tenant requests'),
      ).toBeVisible()

      await user.click(screen.getByRole('button', { name: 'Clear search' }))

      expect(
        screen.queryByText('No matching tenant requests'),
      ).not.toBeInTheDocument()
      expect(searchInput).toHaveValue('')
      expect(searchInput).toHaveFocus()
    })
  })

  describe('selecting requests', () => {
    it('shows the selected tenant request', async () => {
      const user = userEvent.setup()
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({ name: 'tenantName' }),
      ]

      renderComponent()

      await user.click(await screen.findByText('tenantName'))

      expect(
        screen.getByRole('heading', { name: 'Tenant request: tenantName' }),
      ).toBeVisible()
      expect(
        screen.queryByRole('heading', { name: 'Tenant requests' }),
      ).not.toBeInTheDocument()
    })

    it('selects a request using Enter', async () => {
      const user = userEvent.setup()
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({ name: 'tenantName' }),
      ]

      renderComponent()

      const row = await screen.findByRole('row', { name: /tenantName/i })

      row.focus()
      await user.keyboard('{Enter}')

      expect(
        screen.getByRole('heading', { name: 'Tenant request: tenantName' }),
      ).toBeVisible()
    })

    it('does not select a request using another key', async () => {
      const user = userEvent.setup()
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({ name: 'tenantName' }),
      ]

      renderComponent()

      const row = await screen.findByRole('row', { name: /tenantName/i })

      row.focus()
      await user.keyboard('{Space}')

      expect(
        screen.queryByRole('heading', { name: 'Tenant request: tenantName' }),
      ).not.toBeInTheDocument()
    })

    it('returns to the table when Cancel is clicked', async () => {
      const user = userEvent.setup()
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({ name: 'tenantName' }),
      ]

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(
        await screen.findByRole('heading', { name: 'Tenant requests' }),
      ).toBeVisible()
    })
  })

  describe('approving requests', () => {
    it('approves the request and returns to the table', async () => {
      const user = userEvent.setup()
      const tenantRequest = makeTenantRequest({
        name: 'tenantName',
        status: TENANT_REQUEST_STATUS.NEW.value,
      })

      tenantRequestStore.tenantRequests = [tenantRequest]
      tenantRequestStore.updateTenantRequestStatus = vi
        .fn()
        .mockResolvedValue(undefined)

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('combobox', { name: /Status/i }))
      await user.click(screen.getByRole('option', { name: /Approved/i }))
      await user.click(screen.getByRole('button', { name: 'Update status' }))

      await waitFor(() => {
        expect(
          tenantRequestStore.updateTenantRequestStatus,
        ).toHaveBeenCalledWith(
          tenantRequest.id,
          TENANT_REQUEST_STATUS.APPROVED.value,
          undefined,
          'tenantName',
        )
      })

      expect(notificationMock.success).not.toHaveBeenCalled()
      expect(
        await screen.findByRole('heading', { name: 'Tenant requests' }),
      ).toBeVisible()
    })

    it('shows a duplicate-name validation error', async () => {
      const user = userEvent.setup()
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({
          name: 'tenantName',
          status: TENANT_REQUEST_STATUS.NEW.value,
        }),
      ]
      tenantRequestStore.updateTenantRequestStatus = vi
        .fn()
        .mockRejectedValue(new DuplicateEntityError())

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('combobox', { name: /Status/i }))
      await user.click(screen.getByRole('option', { name: /Approved/i }))
      await user.click(screen.getByRole('button', { name: 'Update status' }))

      expect(
        await screen.findByText(
          'Name must be unique for this ministry/organization',
        ),
      ).toBeVisible()
      expect(notificationMock.error).not.toHaveBeenCalled()
    })

    it('clears the duplicate-name error when the name changes', async () => {
      const user = userEvent.setup()
      tenantRequestStore.tenantRequests = [
        makeTenantRequest({
          name: 'tenantName',
          status: TENANT_REQUEST_STATUS.NEW.value,
        }),
      ]
      tenantRequestStore.updateTenantRequestStatus = vi
        .fn()
        .mockRejectedValue(new DuplicateEntityError())

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('combobox', { name: /Status/i }))
      await user.click(screen.getByRole('option', { name: /Approved/i }))
      await user.click(screen.getByRole('button', { name: 'Update status' }))

      expect(
        await screen.findByText(
          'Name must be unique for this ministry/organization',
        ),
      ).toBeVisible()

      const nameInput = screen.getByRole('textbox', {
        name: /Name of tenant/i,
      })

      await user.clear(nameInput)
      await user.type(nameInput, 'uniqueTenantName')

      await waitFor(() => {
        expect(
          screen.queryByText(
            'Name must be unique for this ministry/organization',
          ),
        ).not.toBeInTheDocument()
      })
    })

    it('shows a specific error when the request status has changed', async () => {
      const user = userEvent.setup()
      const error = new DuplicateEntityError()
      error.userMessage = 'Cannot update tenant request with status APPROVED'

      tenantRequestStore.tenantRequests = [
        makeTenantRequest({
          name: 'tenantName',
          status: TENANT_REQUEST_STATUS.NEW.value,
        }),
      ]
      tenantRequestStore.updateTenantRequestStatus = vi
        .fn()
        .mockRejectedValue(error)

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('combobox', { name: /Status/i }))
      await user.click(screen.getByRole('option', { name: /Approved/i }))
      await user.click(screen.getByRole('button', { name: 'Update status' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Requests can only have a status change from "new". Start a new ' +
            'request instead',
        )
      })

      expect(
        screen.queryByText(
          'Name must be unique for this ministry/organization',
        ),
      ).not.toBeInTheDocument()
    })

    it('shows the API user message for a DomainError', async () => {
      const user = userEvent.setup()

      tenantRequestStore.tenantRequests = [
        makeTenantRequest({
          name: 'tenantName',
          status: TENANT_REQUEST_STATUS.NEW.value,
        }),
      ]
      tenantRequestStore.updateTenantRequestStatus = vi
        .fn()
        .mockRejectedValue(new DomainError('message', 'userMessage'))

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('combobox', { name: /Status/i }))
      await user.click(screen.getByRole('option', { name: /Approved/i }))
      await user.click(screen.getByRole('button', { name: 'Update status' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith('userMessage')
      })
    })

    it('shows a generic error for an unexpected failure', async () => {
      const user = userEvent.setup()

      tenantRequestStore.tenantRequests = [
        makeTenantRequest({
          name: 'tenantName',
          status: TENANT_REQUEST_STATUS.NEW.value,
        }),
      ]
      tenantRequestStore.updateTenantRequestStatus = vi
        .fn()
        .mockRejectedValue(new Error('message'))

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('combobox', { name: /Status/i }))
      await user.click(screen.getByRole('option', { name: /Approved/i }))
      await user.click(screen.getByRole('button', { name: 'Update status' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to update tenant request',
        )
      })
    })
  })

  describe('rejecting requests', () => {
    it('rejects the request with notes and returns to the table', async () => {
      const user = userEvent.setup()
      const tenantRequest = makeTenantRequest({
        name: 'tenantName',
        status: TENANT_REQUEST_STATUS.NEW.value,
      })

      tenantRequestStore.tenantRequests = [tenantRequest]
      tenantRequestStore.updateTenantRequestStatus = vi
        .fn()
        .mockResolvedValue(undefined)

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('combobox', { name: /Status/i }))
      await user.click(screen.getByRole('option', { name: /Rejected/i }))
      await user.type(
        screen.getByRole('textbox', { name: /Rejection notes/i }),
        'rejectionReason',
      )
      await user.click(screen.getByRole('button', { name: 'Update status' }))

      await waitFor(() => {
        expect(
          tenantRequestStore.updateTenantRequestStatus,
        ).toHaveBeenCalledWith(
          tenantRequest.id,
          TENANT_REQUEST_STATUS.REJECTED.value,
          'rejectionReason',
        )
      })

      expect(notificationMock.success).not.toHaveBeenCalled()
      expect(
        await screen.findByRole('heading', { name: 'Tenant requests' }),
      ).toBeVisible()
    })

    it('shows an error notification when rejection fails', async () => {
      const user = userEvent.setup()

      tenantRequestStore.tenantRequests = [
        makeTenantRequest({
          name: 'tenantName',
          status: TENANT_REQUEST_STATUS.NEW.value,
        }),
      ]
      tenantRequestStore.updateTenantRequestStatus = vi
        .fn()
        .mockRejectedValue(new Error('fail'))

      renderComponent()

      await user.click(await screen.findByText('tenantName'))
      await user.click(screen.getByRole('combobox', { name: /Status/i }))
      await user.click(screen.getByRole('option', { name: /Rejected/i }))
      await user.type(
        screen.getByRole('textbox', { name: /Rejection notes/i }),
        'rejectionReason',
      )
      await user.click(screen.getByRole('button', { name: 'Update status' }))

      await waitFor(() => {
        expect(notificationMock.error).toHaveBeenCalledWith(
          'Failed to update tenant request',
        )
      })
    })
  })
})
