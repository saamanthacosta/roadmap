import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  act,
  fireEvent,
  renderWithProviders,
  screen,
  setViewportWidth,
} from '@tests/unit/render'
import { BaseDialog } from '@/components/ui/BaseDialog'

describe('BaseDialog', () => {
  it('opens as a centered modal on desktop with title, description and body', () => {
    setViewportWidth(1280)
    renderWithProviders(
      <BaseDialog
        open
        onClose={vi.fn()}
        title="Settings"
        description="Configure the provider"
        data-testid="dialog"
        size="sm"
        showCloseButton
        closeLabel="Close settings"
      >
        <p>Dialog body</p>
      </BaseDialog>,
    )

    const dialog = screen.getByTestId('dialog')
    expect(dialog).toHaveAttribute('open')
    expect(dialog).toHaveAttribute('data-mode', 'modal')
    expect(dialog.className).toContain('max-h-[calc(100dvh-2rem)]')
    expect(dialog.className).toContain('rounded-lg')
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByText('Configure the provider')).toBeInTheDocument()
    expect(screen.getByText('Dialog body')).toBeInTheDocument()
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy()
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy()
    const close = screen.getByRole('button', { name: 'Close settings' })
    expect(close).toBeInTheDocument()
    expect(close.className).toContain('touch-target')
  })

  it('supports left, right and bottom drawer sides below the breakpoint', () => {
    setViewportWidth(390)
    const { rerender } = renderWithProviders(
      <BaseDialog open onClose={vi.fn()} side="left" data-testid="dialog">
        <p>Body</p>
      </BaseDialog>,
    )

    let dialog = screen.getByTestId('dialog')
    expect(dialog).toHaveAttribute('data-mode', 'drawer')
    expect(dialog).toHaveAttribute('data-side', 'left')
    expect(dialog.className).toContain('left-0')
    expect(dialog.className).toContain('right-auto')
    expect(dialog.className).toContain('h-full')
    expect(dialog.className).toContain('safe-top')
    expect(dialog.className).toContain('safe-bottom')
    expect(dialog.className).toContain('safe-left')

    rerender(
      <BaseDialog open onClose={vi.fn()} side="right" data-testid="dialog">
        <p>Body</p>
      </BaseDialog>,
    )
    dialog = screen.getByTestId('dialog')
    expect(dialog).toHaveAttribute('data-side', 'right')
    expect(dialog.className).toContain('right-0')
    expect(dialog.className).toContain('left-auto')
    expect(dialog.className).toContain('safe-right')

    rerender(
      <BaseDialog open onClose={vi.fn()} side="bottom" data-testid="dialog">
        <p>Body</p>
      </BaseDialog>,
    )
    dialog = screen.getByTestId('dialog')
    expect(dialog).toHaveAttribute('data-side', 'bottom')
    expect(dialog.className).toContain('bottom-0')
    expect(dialog.className).toContain('top-auto')
    expect(dialog.className).toContain('rounded-t-xl')
    expect(dialog.className).toContain('safe-x')
    expect(dialog.className).toContain('safe-bottom')
  })

  it('reacts to viewport resize across the breakpoint while open', () => {
    setViewportWidth(1280)
    renderWithProviders(
      <BaseDialog open onClose={vi.fn()} data-testid="dialog">
        <p>Body</p>
      </BaseDialog>,
    )

    const dialog = screen.getByTestId('dialog') as HTMLDialogElement
    expect(dialog).toHaveAttribute('data-mode', 'modal')
    expect(dialog.open).toBe(true)

    act(() => setViewportWidth(390))
    expect(dialog).toHaveAttribute('data-mode', 'drawer')
    expect(dialog).toHaveAttribute('data-side', 'bottom')
    expect(dialog.open).toBe(true)

    act(() => setViewportWidth(768))
    expect(dialog).toHaveAttribute('data-mode', 'modal')
  })

  it('keeps StudyTools as a drawer below lg while centered modal from lg up', () => {
    setViewportWidth(900)
    const { rerender } = renderWithProviders(
      <BaseDialog
        open
        onClose={vi.fn()}
        side="right"
        drawerBelow="lg"
        data-testid="dialog"
      >
        <p>Study</p>
      </BaseDialog>,
    )

    let dialog = screen.getByTestId('dialog')
    expect(dialog).toHaveAttribute('data-mode', 'drawer')
    expect(dialog).toHaveAttribute('data-side', 'right')

    act(() => setViewportWidth(1024))
    dialog = screen.getByTestId('dialog')
    expect(dialog).toHaveAttribute('data-mode', 'modal')

    rerender(
      <BaseDialog
        open
        onClose={vi.fn()}
        side="right"
        drawerBelow="lg"
        data-testid="dialog"
      >
        <p>Study</p>
      </BaseDialog>,
    )
    expect(screen.getByTestId('dialog')).toHaveAttribute('data-mode', 'modal')
  })

  it('closes on backdrop click but not on content click', () => {
    setViewportWidth(1280)
    const onClose = vi.fn()
    renderWithProviders(
      <BaseDialog open onClose={onClose} data-testid="dialog">
        <button type="button">Inside</button>
      </BaseDialog>,
    )

    const dialog = screen.getByTestId('dialog') as HTMLDialogElement
    fireEvent.click(screen.getByRole('button', { name: 'Inside' }))
    expect(dialog.open).toBe(true)
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(dialog)
    expect(dialog.open).toBe(false)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes on Escape, restores focus and keeps content unmounted while closed', async () => {
    setViewportWidth(1280)

    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <BaseDialog
            open={open}
            onClose={() => setOpen(false)}
            title="Details"
            showCloseButton
            closeLabel="Close details"
            data-testid="dialog"
          >
            <button type="button">Inner action</button>
          </BaseDialog>
        </>
      )
    }

    const { user } = renderWithProviders(<Harness />)
    expect(screen.queryByText('Inner action')).not.toBeInTheDocument()

    const trigger = screen.getByRole('button', { name: 'Open' })
    await user.click(trigger)

    const dialog = screen.getByTestId('dialog') as HTMLDialogElement
    expect(dialog.open).toBe(true)
    expect(screen.getByRole('button', { name: 'Inner action' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close details' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(dialog.open).toBe(false)
    expect(screen.queryByText('Inner action')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('closes from the built-in close button and passes aria-label through', async () => {
    setViewportWidth(390)
    const onClose = vi.fn()
    const { user, rerender } = renderWithProviders(
      <BaseDialog
        open
        onClose={onClose}
        side="left"
        aria-label="Sessions"
        data-testid="dialog"
      >
        <p>List</p>
      </BaseDialog>,
    )

    let dialog = screen.getByTestId('dialog') as HTMLDialogElement
    expect(dialog).toHaveAttribute('aria-label', 'Sessions')
    expect(dialog).not.toHaveAttribute('aria-labelledby')

    rerender(
      <BaseDialog
        open
        onClose={onClose}
        side="left"
        title="Sessions"
        showCloseButton
        closeLabel="Close sessions"
        closeButtonTestId="close-btn"
        data-testid="dialog"
      >
        <p>List</p>
      </BaseDialog>,
    )
    dialog = screen.getByTestId('dialog') as HTMLDialogElement
    await user.click(screen.getByTestId('close-btn'))
    expect(dialog.open).toBe(false)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('supports custom header composition', () => {
    setViewportWidth(390)
    renderWithProviders(
      <BaseDialog
        open
        onClose={vi.fn()}
        aria-label="Study tools"
        header={<div data-testid="custom-header">Header</div>}
        data-testid="dialog"
      >
        <p>Body</p>
      </BaseDialog>,
    )

    expect(screen.getByTestId('custom-header')).toBeInTheDocument()
  })
})
