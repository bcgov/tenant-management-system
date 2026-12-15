import { render, screen } from '@testing-library/vue'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import LoadingWrapper from '@/components/ui/LoadingWrapper.vue'
import vuetify from '@/plugins/vuetify'

const renderComponent = (props: {
  delayMilliseconds?: number
  loading: boolean
  loadingMessage?: string
}) =>
  render(LoadingWrapper, {
    global: {
      plugins: [vuetify],
    },
    props,
    slots: {
      default: 'Content',
    },
  })

describe('LoadingWrapper.vue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows content when not loading', () => {
    renderComponent({ loading: false })

    expect(screen.getByText('Content')).toBeVisible()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('shows spinner after no delay', async () => {
    renderComponent({ delayMilliseconds: 0, loading: true })
    vi.runAllTimers()
    await nextTick()

    expect(screen.queryByText('Content')).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeVisible()
  })

  it('shows no spinner before delay', async () => {
    renderComponent({ delayMilliseconds: 300, loading: true })
    vi.advanceTimersByTime(100)
    await nextTick()

    expect(screen.queryByText('Content')).not.toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('shows spinner after delay', async () => {
    renderComponent({ delayMilliseconds: 300, loading: true })
    vi.advanceTimersByTime(300)
    await nextTick()

    expect(screen.queryByText('Content')).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeVisible()
  })

  it('shows spinner and message after delay', async () => {
    renderComponent({
      delayMilliseconds: 300,
      loading: true,
      loadingMessage: 'Loading...',
    })
    vi.advanceTimersByTime(300)
    await nextTick()

    expect(screen.queryByText('Content')).not.toBeInTheDocument()
    expect(screen.getByText('Loading...')).toBeVisible()
    expect(screen.getByRole('progressbar')).toBeVisible()
  })

  it('clears the spinner when loading finishes', async () => {
    const { rerender } = renderComponent({
      delayMilliseconds: 100,
      loading: true,
    })
    vi.advanceTimersByTime(300)
    await nextTick()

    expect(screen.queryByText('Content')).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeVisible()

    await rerender({ loading: false })

    expect(screen.getByText('Content')).toBeVisible()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })
})
