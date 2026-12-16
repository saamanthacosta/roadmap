import { describe, expect, it } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseMarkdown } from '@/components/ui/BaseMarkdown'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('BaseMarkdown', () => {
  it('renders basic inline formatting, links and empty content', async () => {
    const { container } = renderWithProviders(
      <BaseMarkdown
        data-testid="markdown"
        content="**Why we use TestClient:** FastAPI ships `TestClient`, which is *great* and _simple_. See [docs](https://fastapi.tiangolo.com)."
      />,
    )

    expect(screen.getByText('Why we use TestClient:').tagName).toBe('STRONG')
    expect(screen.getByText('TestClient', { selector: 'code' })).toBeInTheDocument()
    expect(screen.getByText('great').tagName).toBe('EM')
    expect(screen.getByText('simple').tagName).toBe('EM')

    const link = screen.getByRole('link', { name: 'docs' })
    expect(link).toHaveAttribute('href', 'https://fastapi.tiangolo.com')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')

    await expectNoA11yViolations(container, { name: 'markdown/inline' })
  })

  it('renders block formatting: headings, lists, blockquote, rule and tables', async () => {
    const { container } = renderWithProviders(
      <BaseMarkdown
        content={[
          '# Heading one',
          '',
          '> A quoted tip',
          '',
          '- first',
          '  - nested',
          '- second',
          '',
          '1. one',
          '2. two',
          '',
          '---',
          '',
          '| Name | Value |',
          '| --- | --- |',
          '| TestClient | FastAPI |',
        ].join('\n')}
      />,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Heading one' })).toBeInTheDocument()
    expect(container.querySelector('blockquote')).toHaveTextContent('A quoted tip')
    expect(screen.getByText('first').closest('ul')).toBeInTheDocument()
    expect(screen.getByText('nested').closest('ul')).toBeInTheDocument()
    expect(screen.getByText('one').closest('ol')).toBeInTheDocument()
    expect(container.querySelector('hr')).toBeInTheDocument()
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'TestClient' })).toBeInTheDocument()

    await expectNoA11yViolations(container, { name: 'markdown/blocks' })
  })

  it('renders fenced code blocks with preserved whitespace, language label and horizontal scroll', () => {
    const { container } = renderWithProviders(
      <BaseMarkdown
        content={['```python', 'def test_app():', '    assert TestClient(app)', '```'].join('\n')}
      />,
    )

    expect(screen.getByText('python')).toBeInTheDocument()
    const pre = container.querySelector('pre')
    expect(pre).toHaveTextContent('def test_app():')
    expect(pre?.textContent).toContain('    assert TestClient(app)')
    expect(pre?.className).toContain('overflow-x-auto')
    expect(pre?.className).toContain('[&>code]:whitespace-pre')
    expect(container.querySelector('code')?.className).toContain('language-python')
  })

  it('renders malformed and unclosed markdown content without dropping text', () => {
    const { container } = renderWithProviders(
      <BaseMarkdown content={'Here is a partial reply **with bold\n\n```js\nconst x = (1'} />,
    )

    expect(container).toHaveTextContent('Here is a partial reply')
    expect(container).toHaveTextContent('const x = (1')
    expect(container.querySelector('pre')).toBeInTheDocument()
  })

  it('updates safely as streaming partial markdown becomes complete', () => {
    const view = renderWithProviders(<BaseMarkdown content="**Bold" />)
    expect(view.container).toHaveTextContent('**Bold')

    view.rerender(<BaseMarkdown content="**Bold** and `code`" />)
    expect(screen.getByText('Bold').tagName).toBe('STRONG')
    expect(screen.getByText('code', { selector: 'code' })).toBeInTheDocument()

    view.rerender(<BaseMarkdown content={'**Bold** and `code`\n\n- item'} />)
    expect(screen.getByText('item').closest('ul')).toBeInTheDocument()
  })

  it('rejects unsafe links and escapes raw HTML as text', () => {
    const { container } = renderWithProviders(
      <BaseMarkdown
        content={[
          '[bad](javascript:alert(1))',
          '[data](data:text/html;base64,PHNjcmlwdD4=)',
          '<script>window.__xss = true</script>',
          '<img src=x onerror="window.__xss = true">',
        ].join('\n\n')}
      />,
    )

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('bad')).toBeInTheDocument()
    expect(screen.getByText('data')).toBeInTheDocument()
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(container).toHaveTextContent('<script>window.__xss = true</script>')
  })

  it('renders nothing for empty or whitespace-only content', () => {
    const { container } = renderWithProviders(
      <>
        <BaseMarkdown content="" />
        <BaseMarkdown content={'   \n  '} />
      </>,
    )

    expect(container).toBeEmptyDOMElement()
  })
})
