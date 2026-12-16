import { describe, expect, it } from 'vitest'
import CheatSheet from '@/components/study/CheatSheet'
import { renderWithProviders, screen, within } from '@tests/unit/render'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('CheatSheet', () => {
  it('renders one titled section per block with its bullet points', async () => {
    const { container } = renderWithProviders(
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
    await expectNoA11yViolations(container, { name: 'study/cheat-sheet' })
  })

  it('shows an empty state for a sheet with no sections', async () => {
    const { container } = renderWithProviders(<CheatSheet cheatSheet={{ sections: [] }} />)

    expect(screen.getByTestId('cheat-sheet-empty')).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'study/cheat-sheet-empty' })
  })
})
