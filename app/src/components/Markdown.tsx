// The 'common' bundle carries ~40 widely used languages instead of all ~190,
// which is the difference between a ~1.3MB and a ~0.6MB app bundle.
import hljs from 'highlight.js/lib/common'
import 'highlight.js/styles/github.css'
import { useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/**
 * Model output rendered as markdown.
 *
 * Note: `rehype-raw` is deliberately NOT enabled. react-markdown escapes raw HTML
 * by default, and that default is the safety property worth keeping for text a
 * model produced.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code(props) {
            const { children, className, ...rest } = props
            const match = /language-(\w+)/.exec(className ?? '')
            // Inline code has no language class and no newline.
            if (!match) {
              return (
                <code className="inline-code" {...rest}>
                  {children}
                </code>
              )
            }
            return (
              <CodeBlock language={match[1]}>{String(children)}</CodeBlock>
            )
          },
          a(props) {
            return <a {...props} target="_blank" rel="noreferrer noopener" />
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}

function CodeBlock({
  language,
  children,
}: {
  language: string
  children: string
}) {
  const ref = useRef<HTMLElement>(null)
  const code = children.replace(/\n$/, '')

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Re-highlight on every change: during streaming the block grows token by token.
    try {
      el.innerHTML = hljs.highlight(code, {
        language: hljs.getLanguage(language) ? language : 'plaintext',
        ignoreIllegals: true,
      }).value
    } catch {
      el.textContent = code
    }
  }, [code, language])

  return (
    <div className="code-block">
      <div className="code-lang">{language}</div>
      <pre>
        <code ref={ref} className={`language-${language}`} />
      </pre>
    </div>
  )
}
