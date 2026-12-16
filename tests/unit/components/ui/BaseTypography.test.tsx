import { describe, expect, it } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseTypography } from '@/components/ui/BaseTypography'

describe('BaseTypography', () => {
  it('renders the requested semantic heading with the variant classes', () => {
    renderWithProviders(
      <BaseTypography as="h2" variant="heading">
        Roadmap title
      </BaseTypography>,
    )

    const heading = screen.getByRole('heading', { level: 2, name: 'Roadmap title' })
    expect(heading.tagName).toBe('H2')
    expect(heading.className).toContain('text-base')
    expect(heading.className).toContain('text-fg')
  })

  it('defaults to a paragraph and keeps caller classes and attributes', () => {
    renderWithProviders(
      <BaseTypography data-testid="copy" className="mt-2 custom">
        Body copy
      </BaseTypography>,
    )

    const copy = screen.getByTestId('copy')
    expect(copy.tagName).toBe('P')
    expect(copy.className).toContain('text-fg-body')
    expect(copy.className).toContain('mt-2')
  })

  it('supports heading levels h1, h3 and h4 without changing their semantics', () => {
    renderWithProviders(
      <>
        <BaseTypography as="h1" variant="appTitle">
          App
        </BaseTypography>
        <BaseTypography as="h3" variant="overline">
          Section
        </BaseTypography>
        <BaseTypography as="h4" variant="titleSm">
          Card
        </BaseTypography>
      </>,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'App' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Section' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 4, name: 'Card' })).toBeInTheDocument()
  })
})
