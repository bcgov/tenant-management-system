import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import SimpleDialog from '@/components/ui/SimpleDialog.vue'
import vuetify from '@/plugins/vuetify'

const renderComponent = (
  props: {
    buttons?: { action: string; text: string; type?: 'primary' | 'secondary' }[]
    maxWidth?: number
    message?: string
    modelValue?: boolean
    onButtonClick?: (action: string) => void
    title?: string
  } = {},
) =>
  render(SimpleDialog, {
    props: {
      message: 'My Message',
      modelValue: true,
      title: 'My Title',
      ...props,
    },
    slots: {
      default: 'Slot Content',
    },
    global: {
      plugins: [vuetify],
    },
  })

describe('SimpleDialog.vue', () => {
  it('uses the default width when maxWidth is 0', () => {
    renderComponent({ maxWidth: 0 })

    expect(screen.getByRole('dialog')).toBeVisible()
  })

  it('renders the message and title', () => {
    renderComponent()

    expect(screen.getByText('My Title')).toBeVisible()
    expect(screen.getByText('My Message')).toBeVisible()
  })

  it('renders slot content', () => {
    renderComponent()

    expect(screen.getByText('Slot Content')).toBeVisible()
  })

  it('renders a primary button', () => {
    renderComponent({
      buttons: [{ text: 'Confirm', action: 'confirm', type: 'primary' }],
    })

    expect(screen.getByRole('button', { name: 'Confirm' })).toBeVisible()
  })

  it('renders a secondary button', () => {
    renderComponent({
      buttons: [{ text: 'Cancel', action: 'cancel', type: 'secondary' }],
    })

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible()
  })

  it('renders multiple buttons', () => {
    renderComponent({
      buttons: [
        { text: 'Confirm', action: 'confirm', type: 'primary' },
        { text: 'Cancel', action: 'cancel', type: 'secondary' },
      ],
    })

    expect(screen.getByRole('button', { name: 'Confirm' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible()
  })

  it('emits buttonClick with the action when a button is clicked', async () => {
    const user = userEvent.setup()
    const onButtonClick = vi.fn()

    renderComponent({
      buttons: [{ text: 'Confirm', action: 'confirm', type: 'primary' }],
      onButtonClick: onButtonClick,
    })

    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(onButtonClick).toHaveBeenCalledExactlyOnceWith('confirm')
  })

  it('emits update:modelValue with false when a button is clicked', async () => {
    const user = userEvent.setup()
    const onUpdateModelValue = vi.fn()

    render(SimpleDialog, {
      props: {
        message: 'My Message',
        modelValue: true,
        title: 'My Title',
        buttons: [{ text: 'Confirm', action: 'confirm', type: 'primary' }],
        'onUpdate:modelValue': onUpdateModelValue,
      },
      global: {
        plugins: [vuetify],
      },
    })

    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(onUpdateModelValue).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('renders no buttons when none are provided', () => {
    renderComponent()

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('does not display the dialog when closed', () => {
    renderComponent({ modelValue: false })

    expect(screen.queryByText('My Title')).not.toBeInTheDocument()
    expect(screen.queryByText('My Message')).not.toBeInTheDocument()
  })
})
