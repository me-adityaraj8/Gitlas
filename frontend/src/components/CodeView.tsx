/**
 * Syntax-highlighted code with line numbers. Can highlight a line range (a
 * citation or a selection) and mark individual lines (search matches).
 */
import { Highlight } from 'prism-react-renderer'
import { useEffect, useRef } from 'react'
import type { MouseEvent } from 'react'

import { codeTheme, prismLanguage } from '../lib/code'

export type LineRange = { start: number; end: number }

type Props = {
  code: string
  language: string
  path?: string
  /** Line number of the first line of `code` (snippets start mid-file). */
  firstLine?: number
  highlight?: LineRange | null
  marked?: number[]
  onLineClick?: (line: number, event: MouseEvent) => void
  /** Scroll the highlighted range into view inside this component's own scroll box. */
  scrollToHighlight?: boolean
  className?: string
}

// Line numbers ke saath syntax-highlighted code dikhata hai. Citation ki lines highlight karta hai,
// search matches mark karta hai, aur chahe toh highlight wali line tak khud scroll kar deta hai.
export function CodeView({
  code,
  language,
  path = '',
  firstLine = 1,
  highlight = null,
  marked = [],
  onLineClick,
  scrollToHighlight = false,
  className = '',
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const start = highlight?.start

  useEffect(() => {
    if (!scrollToHighlight || !start || !box.current) return
    const row = box.current.querySelector<HTMLElement>(`[data-line="${start}"]`)
    if (row) box.current.scrollTop = Math.max(0, row.offsetTop - box.current.clientHeight / 4)
  }, [scrollToHighlight, start, code])

  const markedLines = new Set(marked)

  return (
    <Highlight
      code={code.replace(/\n$/, '')}
      language={prismLanguage(language, path)}
      theme={codeTheme}
    >
      {({ tokens, getLineProps, getTokenProps }) => (
        <div ref={box} className={`relative overflow-auto font-mono text-[13px] ${className}`}>
          <pre className="min-w-max py-3 leading-[1.65]">
            {tokens.map((line, index) => {
              const number = firstLine + index
              const inRange = highlight ? number >= highlight.start && number <= highlight.end : false
              const state = inRange ? 'line-highlight' : markedLines.has(number) ? 'line-marked' : ''
              const lineProps = getLineProps({ line })
              return (
                <div
                  key={number}
                  {...lineProps}
                  data-line={number}
                  className={`${lineProps.className} flex ${state}`}
                >
                  <span
                    aria-hidden="true"
                    onClick={onLineClick ? (event) => onLineClick(number, event) : undefined}
                    className={`w-14 shrink-0 pr-4 text-right select-none ${
                      inRange ? 'text-highlight/90' : 'text-mist-faint/80'
                    } ${onLineClick ? 'cursor-pointer hover:text-mist' : ''}`}
                  >
                    {number}
                  </span>
                  <span className="pr-8 whitespace-pre">
                    {line.map((token, key) => (
                      <span key={key} {...getTokenProps({ token })} />
                    ))}
                  </span>
                </div>
              )
            })}
          </pre>
        </div>
      )}
    </Highlight>
  )
}
