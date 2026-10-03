import 'highlight.js/styles/github.css'
import type { ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'

// Module-level so they keep one identity. react-markdown uses each override as
// an element type; a fresh function per render is a *different* type to React,
// so every re-render (e.g. the model-status poll) would unmount and remount all
// code blocks. The collapse while they remount clamps the scroll position.
const remarkPlugins = [remarkGfm]

// Tokens arrive as ordinary React elements.
// no innerHTML anywhere, and a code block is never painted empty.
const rehypePlugins = [rehypeHighlight]

const components: Components = {
  // A fenced block with a language gets the labelled frame. Without one it
  // stays a bare <pre>, as before.
  pre({ node, children }) {
    const code = node?.children[0]
    const classes = code?.type === 'element' ? code.properties.className : undefined
    const language = Array.isArray(classes)
      ? classes.map(String).find((c) => c.startsWith('language-'))?.slice(9)
      : undefined
    if (!language) return <pre>{children}</pre>
    return (
      <div className="code-block">
        <div className="code-lang">{language}</div>
        <pre>{children}</pre>
      </div>
    )
  },
  code(props) {
    const { children, className, node: _node, ...rest } = props
    // Inline code (and an unlabelled fence) has no language class.
    if (!/language-\w+/.test(className ?? '')) {
      return (
        <code className="inline-code" {...rest}>
          {children}
        </code>
      )
    }
    return <code className={className}>{trimTrailingNewline(children)}</code>
  },
  a(props) {
    return <a {...props} target="_blank" rel="noreferrer noopener" />
  },
}

/** Markdown keeps the fence's final newline, which <pre> renders as a blank line. */
function trimTrailingNewline(children: ReactNode): ReactNode {
  if (typeof children === 'string') return children.replace(/\n$/, '')
  if (Array.isArray(children)) {
    const last = children[children.length - 1]
    if (typeof last === 'string') {
      return [...children.slice(0, -1), last.replace(/\n$/, '')]
    }
  }
  return children
}

/** Model output rendered as markdown. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
