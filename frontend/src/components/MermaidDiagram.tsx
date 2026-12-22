/**
 * Draws a Mermaid diagram (```mermaid blocks in wiki pages and answers), or
 * shows its source as code when it isn't a valid diagram. Loading and drawing
 * live in lib/mermaid.ts.
 */
import { useEffect, useState } from 'react'

import { drawDiagram, drawnDiagrams } from '../lib/mermaid'
import { useTheme } from '../lib/theme'
import { CodeView } from './CodeView'

// Mermaid text se diagram banata hai. Pehle se bana ho toh cache se turant dikhata hai, banne tak
// "Drawing the diagram", aur text galat ho toh diagram ki jagah uska code. `current` flag purane
// diagram ka late result naye pe chadhne se rokta hai.
export function MermaidDiagram({ code }: { code: string }) {
  const theme = useTheme()
  const key = `${theme}:${code}` // the same diagram is drawn once per theme
  // The last result: its key, and its SVG (null when it couldn't be drawn).
  const [result, setResult] = useState<{ key: string; svg: string | null } | null>(null)
  const svg = drawnDiagrams.get(key) ?? (result?.key === key ? result.svg : undefined)

  useEffect(() => {
    if (drawnDiagrams.has(key)) return
    let current = true
    drawDiagram(code, theme).then(
      (markup) => current && setResult({ key, svg: markup }),
      () => current && setResult({ key, svg: null }),
    )
    return () => {
      current = false
    }
  }, [code, theme, key])

  if (svg === null) {
    return (
      <figure className="code-block">
        <CodeView code={code} language="" />
        <figcaption className="border-t border-line px-3 py-1.5 text-[12px] text-ink-faint">
          This diagram couldn&apos;t be drawn, so its source is shown instead.
        </figcaption>
      </figure>
    )
  }
  if (svg === undefined) {
    return (
      <div className="diagram diagram-loading" role="status">
        Drawing the diagram
      </div>
    )
  }
  return (
    // Safe to insert: Mermaid builds the SVG from an allow-list of tags and escapes all text.
    <div className="diagram" role="img" aria-label="Diagram" dangerouslySetInnerHTML={{ __html: svg }} />
  )
}
