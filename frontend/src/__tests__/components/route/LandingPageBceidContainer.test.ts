import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'

import { createMockAuthStore } from '@/__tests__/__helpers__/useAuthStore.mock'

import LandingPageBceidContainer from '@/components/route/LandingPageBceidContainer.vue'

const vuetify = createVuetify()

let currentAuthStore = createMockAuthStore()
vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: () => currentAuthStore,
}))

const renderComponent = () =>
  render(LandingPageBceidContainer, {
    global: {
      plugins: [vuetify],
    },
  })

describe('LandingPageBceidContainer.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    currentAuthStore = createMockAuthStore()
  })

  it('renders the welcome message', () => {
    renderComponent()

    expect(
      screen.getByRole('heading', { name: 'Welcome to CSTAR' }),
    ).toBeVisible()
    expect(
      screen.getByText(/Thank you for logging in with your BCeID/),
    ).toBeVisible()
  })

  it('calls logout when the logout button is clicked', async () => {
    const user = userEvent.setup()

    renderComponent()
    await user.click(screen.getByRole('button', { name: 'Log out' }))

    expect(currentAuthStore.logout).toHaveBeenCalledOnce()
  })
})
