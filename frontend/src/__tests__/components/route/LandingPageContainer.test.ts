import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockAuthStore } from '@/__tests__/__helpers__/useAuthStore.mock'

import LandingPageContainer from '@/components/route/LandingPageContainer.vue'
import vuetify from '@/plugins/vuetify'

let currentAuthStore = createMockAuthStore()
vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: () => currentAuthStore,
}))

vi.mock('@/services/config.service', () => ({
  config: {
    link: {
      contactUs: 'https://contact-us.example.com',
      documentation: 'https://documentation.example.com',
      notify: 'https://notify.example.com',
      submit: 'https://submit.example.com',
      workflow: 'https://workflow.example.com',
    },
    oidc: {
      hintBceidBusiness: 'hint-bceid-business',
      hintIdir: 'hint-idir',
    },
  },
}))

const renderComponent = () =>
  render(LandingPageContainer, {
    global: {
      plugins: [vuetify],
    },
  })

describe('LandingPageContainer.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    currentAuthStore = createMockAuthStore()
  })

  it('renders both login buttons', () => {
    renderComponent()

    expect(screen.getByRole('button', { name: 'IDIR' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Business BCeID' })).toBeVisible()
  })

  it('calls login with idirHint when IDIR button is clicked', async () => {
    const user = userEvent.setup()

    renderComponent()
    await user.click(screen.getByRole('button', { name: 'IDIR' }))

    expect(currentAuthStore.login).toHaveBeenCalledExactlyOnceWith({
      idpHint: 'hint-idir',
    })
  })

  it('calls login with businessBceidHint when Business BCeID button is clicked', async () => {
    const user = userEvent.setup()

    renderComponent()
    await user.click(screen.getByRole('button', { name: 'Business BCeID' }))

    expect(currentAuthStore.login).toHaveBeenCalledExactlyOnceWith({
      idpHint: 'hint-bceid-business',
    })
  })
})
