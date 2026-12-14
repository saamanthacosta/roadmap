import { describe, expect, it } from 'vitest'
import CheatSheet from './CheatSheet'
import { renderWithProviders, screen, within } from '../test/render'

describe('CheatSheet', () => {
  it('renders one titled section per block with its bullet points', () => {
    renderWithProviders(
      <CheatSheet
        cheatSheet={{
          sections: [
            { title: 'Ownership', points: ['One owner per value.', 'Dropping frees it.'] },
            { title: 'Borrowing', points: ['Use &T for shared reads.'] },
          ],
        }}
      />,
    )

    const sheet = screen.getByTestId('cheat-sheet')
    expect(screen.getAllByTestId('cheat-sheet-section')).toHaveLength(2)
    expect(within(sheet).getByRole('heading', { name: 'Ownership' })).toBeInTheDocument()
    expect(within(sheet).getByText('Dropping frees it.')).toBeInTheDocument()
  })

  it('shows an empty state for a sheet with no sections', () => {
    renderWithProviders(<CheatSheet cheatSheet={{ sections: [] }} />)

    expect(screen.getByTestId('cheat-sheet-empty')).toBeInTheDocument()
  })
})
