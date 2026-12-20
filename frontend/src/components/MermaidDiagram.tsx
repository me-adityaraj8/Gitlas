/**
 * Draws a Mermaid diagram (```mermaid blocks in wiki pages and answers), or
 * shows its source as code when it isn't a valid diagram. Loading and drawing
 * live in lib/mermaid.ts.
 */
import { useEffect, useState } from 'react'

import { drawDiagram, drawnDiagrams } from '../lib/mermaid'
import { CodeView } from './CodeView'

// Mermaid text se diagram banata hai. Pehle se bana ho toh cache se turant dikhata hai, banne tak
// "Drawing the diagram", aur text galat ho toh diagram ki jagah uska code. `current` flag purane
// diagram ka late result naye pe chadhne se rokta hai.
export function MermaidDiagram({ code }: { code: string }) {
  // The last result: its source, and its SVG (null when it couldn't be drawn).
  const [result, setResult] = useState<{ code: string; svg: string | null } | null>(null)
  const svg = drawnDiagrams.get(code) ?? (result?.code === code ? result.svg : undefined)

  useEffect(() => {
    if (drawnDiagrams.has(code)) return
    let current = true
    drawDiagram(code).then(
      (markup) => current && setResult({ code, svg: markup }),
      () => current && setResult({ code, svg: null }),
    )
    return () => {
      current = false
    }
  }, [code])

  if (svg === null) {
    return (
      <figure className="code-block">
        <CodeView code={code} language="" />
        <figcaption className="border-t border-hairline px-3 py-1.5 text-[12px] text-mist-faint">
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
