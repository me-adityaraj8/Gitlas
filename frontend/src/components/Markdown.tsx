/**
 * Renders answers, guides and wiki pages. Markdown comes from the model, so raw
 * HTML is not rendered (react-markdown escapes it by default) and links open in
 * a new tab. Citation markers like [S1] become buttons that reveal the cited
 * code, unless the page passes its own renderCitation. ```mermaid blocks are
 * drawn as diagrams.
 */
import type { ReactNode } from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'

import { citationNumber, linkCitations } from '../lib/citations'
import { lineRange } from '../lib/format'
import type { Citation } from '../lib/types'
import { CodeView } from './CodeView'
import { MermaidDiagram } from './MermaidDiagram'

// [S1] jaise citation ko chhota numbered button banata hai; hover pe file aur lines dikhti hain,
// click pe woh code khulta hai.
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

// Sphinx, the tool behind most Python docs, marks names like this: :class:`~flask.Flask`.
const SPHINX_NAME = /```[\s\S]*?```|:(?:[a-z]+:)?[a-z]+:`([^`\n]+)`/g

// Python docs ka markup model kabhi waisa hi copy kar deta hai, aur page pe ":class:" dikhta hai.
// Yahan sirf naam rakhte hain, jaise `Flask`. Code blocks ko nahi chhedte.
function withoutSphinx(markdown: string): string {
  return markdown.replace(SPHINX_NAME, (all, name?: string) =>
    name ? `\`${name.replace(/^(~.*\.|[~.])/, '')}\`` : all,
  )
}

// Model ka likha Markdown (answers, guide, wiki) render karta hai. Raw HTML render nahi hota
// (safety), links naye tab mein khulte hain, [S1] citation chip ya custom link ban jaata hai, code
// blocks highlight hote hain aur ```mermaid diagram ban jaata hai.
export function Markdown({
  children,
  citations = [],
  onCite,
  activeCitation,
  renderCitation,
  headingIds = false,
  className = 'prose-answer',
}: {
  children: string
  citations?: Citation[]
  onCite?: (citation: Citation) => void
  activeCitation?: string | null
  /** Replaces the numbered chip, e.g. with a link to the cited lines. */
  renderCitation?: (citation: Citation) => ReactNode
  /** Give headings ids from their text ("section-request-flow"), for an "On this page" list. */
  headingIds?: boolean
  className?: string
}) {
  const byId = new Map(citations.map((citation) => [citation.id, citation]))

  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={headingIds ? [[rehypeSlug, { prefix: 'section-' }]] : []}
        urlTransform={(url) => (url.startsWith('cite:') ? url : defaultUrlTransform(url))}
        components={{
          a({ href = '', children: text }) {
            if (href.startsWith('cite:')) {
              const citation = byId.get(href.slice('cite:'.length))
              if (!citation) return null
              if (renderCitation) return renderCitation(citation)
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
            if (language === 'mermaid') return <MermaidDiagram code={source.trim()} />
            return (
              <div className="code-block">
                <CodeView code={source} language={language ?? ''} />
              </div>
            )
          },
        }}
      >
        {linkCitations(withoutSphinx(children))}
      </ReactMarkdown>
    </div>
  )
}
