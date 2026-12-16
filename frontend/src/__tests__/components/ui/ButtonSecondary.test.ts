import userEvent from '@testing-library/user-event'
import { render, screen } from '@testing-library/vue'
import { describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'

import ButtonSecondary from '@/components/ui/ButtonSecondary.vue'

const vuetify = createVuetify()

const renderComponent = (props = {}) =>
  render(ButtonSecondary, {
    props: {
      text: 'Click Me',
      ...props,
    },
    global: {
      plugins: [vuetify],
    },
  })

describe('ButtonSecondary', () => {
  it('renders the provided text', () => {
    renderComponent({ text: 'Submit' })

    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument()
  })

  it('emits click event when clicked', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    renderComponent({ onClick })
    await user.click(screen.getByRole('button', { name: 'Click Me' }))

    expect(onClick).toHaveBeenCalledOnce()
  })

  it('does not emit click event when disabled', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    renderComponent({ disabled: true, onClick })
    const button = screen.getByRole('button', { name: 'Click Me' })

    expect(button).toBeDisabled()

    await user.click(button)

    expect(onClick).not.toHaveBeenCalled()
  })
})
