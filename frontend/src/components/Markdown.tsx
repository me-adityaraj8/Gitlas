/**
 * Renders answers and guides. Markdown comes from the model, so raw HTML is
 * not rendered (react-markdown escapes it by default) and links open in a new
 * tab. Citation markers like [S1] become buttons that reveal the cited code.
 */
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'

import { citationNumber, linkCitations } from '../lib/citations'
import { lineRange } from '../lib/format'
import type { Citation } from '../lib/types'
import { CodeView } from './CodeView'

export function CitationChip({
  citation,
  onSelect,
  active = false,
}: {
  citation: Citation
  onSelect?: (citation: Citation) => void
  active?: boolean
}) {
  const where = `${citation.path} ${lineRange(citation.start_line, citation.end_line)}`
  return (
    <button
      type="button"
      className={`cite-chip ${active ? 'cite-chip-active' : ''}`}
      title={where}
      aria-label={`Source ${citationNumber(citation.id)}: ${where}`}
      onClick={() => onSelect?.(citation)}
    >
      {citationNumber(citation.id)}
    </button>
  )
}

export function Markdown({
  children,
  citations = [],
  onCite,
  activeCitation,
}: {
  children: string
  citations?: Citation[]
  onCite?: (citation: Citation) => void
  activeCitation?: string | null
}) {
  const byId = new Map(citations.map((citation) => [citation.id, citation]))

  return (
    <div className="prose-answer">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => (url.startsWith('cite:') ? url : defaultUrlTransform(url))}
        components={{
          a({ href = '', children: text }) {
            if (href.startsWith('cite:')) {
              const citation = byId.get(href.slice('cite:'.length))
              if (!citation) return null
              return (
                <CitationChip
                  citation={citation}
                  onSelect={onCite}
                  active={activeCitation === citation.id}
                />
              )
            }
            return (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {text}
              </a>
            )
          },
          pre({ children: block }) {
            return <>{block}</>
          },
          code({ className, children: text }) {
            const source = String(text ?? '')
            const language = /language-([\w+-]+)/.exec(className ?? '')?.[1]
            if (!language && !source.includes('\n')) return <code>{text}</code>
            return (
              <div className="code-block">
                <CodeView code={source} language={language ?? ''} />
              </div>
            )
          },
        }}
      >
        {linkCitations(children)}
      </ReactMarkdown>
    </div>
  )
}
