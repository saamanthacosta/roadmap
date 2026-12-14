import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import ChatSidebar from './ChatSidebar'
import { renderWithProviders, screen, within } from '../test/render'
import { sampleChatSession } from '../test/fixtures'

function sidebar(overrides: Partial<ComponentProps<typeof ChatSidebar>> = {}) {
  return (
    <ChatSidebar
      sessions={[sampleChatSession]}
      activeId={sampleChatSession.id}
      storageAvailable
      onCreate={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      open={false}
      onClose={vi.fn()}
      {...overrides}
    />
  )
}

describe('ChatSidebar', () => {
  it('opens the session menu and renames in place', async () => {
    const onRename = vi.fn()
    const { user } = renderWithProviders(sidebar({ onRename }))
    const list = screen.getByTestId('sidebar')

    await user.click(within(list).getByTestId('sidebar-session-menu-trigger'))
    expect(within(list).getByTestId('sidebar-session-menu')).toBeInTheDocument()

    await user.click(within(list).getByTestId('sidebar-session-rename-button'))
    const input = within(list).getByTestId('sidebar-rename-input')
    await user.clear(input)
    await user.type(input, 'Rust deep dive{Enter}')

    expect(onRename).toHaveBeenCalledWith(sampleChatSession.id, 'Rust deep dive')
    expect(within(list).queryByTestId('sidebar-rename-input')).not.toBeInTheDocument()
  })

  it('asks for confirmation before deleting', async () => {
    const onDelete = vi.fn()
    const { user } = renderWithProviders(sidebar({ onDelete }))
    const list = screen.getByTestId('sidebar')

    await user.click(within(list).getByTestId('sidebar-session-menu-trigger'))
    await user.click(within(list).getByTestId('sidebar-session-delete-button'))
    expect(within(list).getByTestId('sidebar-delete-confirm')).toBeInTheDocument()

    await user.click(within(list).getByTestId('sidebar-delete-confirm-button'))
    expect(onDelete).toHaveBeenCalledWith(sampleChatSession.id)
  })

  it('creates a session and moves through the list with the keyboard', async () => {
    const onCreate = vi.fn()
    const { user } = renderWithProviders(
      sidebar({
        onCreate,
        sessions: [
          sampleChatSession,
          { ...sampleChatSession, id: 'session-rust-2', title: 'Rust ownership' },
        ],
      }),
    )
    const list = screen.getByTestId('sidebar')

    await user.click(within(list).getByTestId('sidebar-new-session-button'))
    expect(onCreate).toHaveBeenCalledTimes(1)

    const selects = within(list).getAllByTestId('sidebar-session-select-button')
    selects[0].focus()
    await user.keyboard('{ArrowDown}')
    expect(selects[1]).toHaveFocus()
  })

  it('lists an empty state without sessions', () => {
    renderWithProviders(sidebar({ sessions: [] }))
    const list = screen.getByTestId('sidebar')

    expect(within(list).getByTestId('sidebar-empty')).toBeInTheDocument()
  })
})
