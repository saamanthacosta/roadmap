import { Children, isValidElement, type HTMLAttributes, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cx, markdownClasses } from './styles'

export interface BaseMarkdownProps
  extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Markdown source (assistant model output). Raw HTML is escaped as text. */
  content: string
}

/**
 * Only allow explicit safe schemes; relative URLs stay usable. Returns an empty
 * string for anything else so unsafe links render as plain text.
 */
export function safeMarkdownUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  const colon = trimmed.indexOf(':')
  const slash = trimmed.indexOf('/')
  const question = trimmed.indexOf('?')
  const hash = trimmed.indexOf('#')
  const hasScheme =
    colon > 0 &&
    (slash === -1 || colon < slash) &&
    (question === -1 || colon < question) &&
    (hash === -1 || colon < hash)
  if (!hasScheme) return trimmed
  return /^(https?|mailto|tel)$/i.test(trimmed.slice(0, colon)) ? trimmed : ''
}

/** Extract an optional `language-*` label from a fenced code block's child. */
function codeLanguage(children: ReactNode): string | undefined {
  const child = Children.toArray(children)[0]
  if (!isValidElement<{ className?: string }>(child)) return undefined
  const match = /(?:^|\s)language-([\w-]+)/.exec(child.props.className ?? '')
  return match?.[1]
}

const components: Components = {
  p: ({ children }) => <p className={markdownClasses.paragraph}>{children}</p>,
  h1: ({ children }) => <h1 className={markdownClasses.h1}>{children}</h1>,
  h2: ({ children }) => <h2 className={markdownClasses.h2}>{children}</h2>,
  h3: ({ children }) => <h3 className={markdownClasses.h3}>{children}</h3>,
  h4: ({ children }) => <h4 className={markdownClasses.h4}>{children}</h4>,
  h5: ({ children }) => <h5 className={markdownClasses.h5}>{children}</h5>,
  h6: ({ children }) => <h6 className={markdownClasses.h6}>{children}</h6>,
  strong: ({ children }) => <strong className={markdownClasses.strong}>{children}</strong>,
  em: ({ children }) => <em className={markdownClasses.emphasis}>{children}</em>,
  code: ({ children, className }) => (
    <code className={cx(markdownClasses.inlineCode, className)}>{children}</code>
  ),
  pre: ({ children }) => {
    const language = codeLanguage(children)
    return (
      <div className={markdownClasses.codeBlock}>
        {language ? <span className={markdownClasses.codeLanguage}>{language}</span> : null}
        <pre className={markdownClasses.pre}>{children}</pre>
      </div>
    )
  },
  ul: ({ children }) => (
    <ul className={cx(markdownClasses.list, 'list-disc marker:text-fg-muted')}>
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className={cx(markdownClasses.list, 'list-decimal marker:text-fg-muted')}>
      {children}
    </ol>
  ),
  li: ({ children }) => <li className={markdownClasses.listItem}>{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className={markdownClasses.blockquote}>{children}</blockquote>
  ),
  a: ({ href, children, title }) => {
    if (!href) return <span>{children}</span>
    return (
      <a
        href={href}
        title={title}
        target="_blank"
        rel="noopener noreferrer"
        className={markdownClasses.link}
      >
        {children}
      </a>
    )
  },
  hr: () => <hr className={markdownClasses.hr} />,
  table: ({ children }) => (
    <div className={markdownClasses.tableWrapper}>
      <table className={markdownClasses.table}>{children}</table>
    </div>
  ),
  th: ({ children }) => <th className={markdownClasses.th}>{children}</th>,
  td: ({ children }) => <td className={markdownClasses.td}>{children}</td>,
  img: ({ src, alt, title }) => {
    if (!src) return null
    return (
      <img
        src={src}
        alt={alt ?? ''}
        title={title}
        loading="lazy"
        className={markdownClasses.image}
      />
    )
  },
}

/**
 * Shared safe Markdown renderer for assistant prose.
 *
 * Parses Markdown into React elements: raw HTML is escaped (never injected as
 * HTML), unsafe URL schemes are rejected and links open in a new tab with
 * `noopener noreferrer`. Styling uses the semantic theme tokens so light/dark
 * contrast stays consistent across both chats.
 */
export function BaseMarkdown({ content, className, ...rest }: BaseMarkdownProps) {
  if (!content || content.trim().length === 0) return null

  return (
    <div className={cx(markdownClasses.root, className)} {...rest}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={safeMarkdownUrl}
      >
        {content}
      </Markdown>
    </div>
  )
}

export default BaseMarkdown
