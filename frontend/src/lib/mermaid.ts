/**
 * Loads Mermaid, the diagram library, and draws diagrams with it.
 *
 * - Mermaid is large, so it is downloaded only when a diagram needs it, or a
 *   little earlier, in idle time (WikiView calls loadMermaid()).
 * - Diagrams are written by the model, so they are drawn with securityLevel
 *   "stricter": no scripts, no click handlers, relative links only.
 * - Models often forget the quotes around labels, so a refused diagram is tried again with them.
 * - Each drawn diagram is kept by its source, so going back to a page shows it at once.
 */
import type { Mermaid } from 'mermaid'

import type { Theme } from './theme'

/** "theme:source" -> its SVG markup, for diagrams already drawn. */
export const drawnDiagrams = new Map<string, string>()

let library: Promise<Mermaid> | null = null
let counter = 0

// Mermaid mixes its own shades from these, so it needs plain hex values rather than CSS variables.
// They match the tokens in index.css.
const COLORS: Record<Theme, Record<string, string>> = {
  light: { canvas: '#fafcfb', box: '#ecf2f1', line: '#bfcdca', ink: '#0a2027', muted: '#435a5c' },
  dark: { canvas: '#242424', box: '#343434', line: '#595959', ink: '#f3f3f3', muted: '#bebebe' },
}

// Mermaid library ko sirf zarurat pe ek hi baar download karta hai. Library badi hai, isliye main
// bundle mein nahi rakhi. Font load hone ka bhi wait karta hai, kyunki labels usi se naape jaate hain.
export function loadMermaid(): Promise<Mermaid> {
  library ??= import('mermaid').then(async ({ default: mermaid }) => {
    await document.fonts?.ready
    return mermaid
  })
  return library
}

// Labels to leave alone: quoted ones, and shapes with brackets of their own, like [(database)].
const FINISHED = /^(".*"|\(.*\)|\[.*\]|\{.*\}|[/\\].*[/\\])$/

// Model aksar flowchart ke labels pe quotes lagana bhool jaata hai, jaise B[load(file)], aur tab
// Mermaid poora diagram mana kar deta hai. Yeh function quotes laga deta hai.
/** B[load(file)] -> B["load(file)"], for every label of a flowchart that has no quotes yet. */
export function quoteLabels(code: string): string {
  if (!/^\s*(flowchart|graph)\b/.test(code)) return code

  // Ek label pe quotes lagata hai. Andar ke " aur < ko Mermaid ke code (#quot;) mein likhna padta hai.
  const quoted = (label: string) =>
    FINISHED.test(label) ? label : `"${label.replace(/"/g, '#quot;').replace(/<(?!br)/g, '#lt;')}"`

  let text = code.replace(/([->=]\|)([^|\n]+)\|/g, (_, arrow, label) => `${arrow}${quoted(label)}|`)
  for (const [open, close] of ['[]', '{}', '()']) {
    // Labels can contain brackets, so a node ends at the one before an arrow or the end of the line.
    // Text in quotes is matched first, and skipped.
    const node = new RegExp(`"[^"\\n]*"|(\\w\\${open})(.+?)\\${close}(?=\\s*(?:$|[-=~<&;:]))`, 'gm')
    text = text.replace(node, (all, start, label) => (start ? start + quoted(label) + close : all))
  }
  return text
}

// Diagram ke text ko check karke chune hue theme ke rangon mein SVG banata hai aur cache mein rakhta
// hai, taaki page pe wapas aane pe turant dikhe. Mermaid mana kare toh ek baar quotes laga ke dekhta
// hai; phir bhi galat ho toh reject karta hai, aur UI code dikha deta hai.
/** Draw a diagram to SVG markup. Rejects when the text isn't a valid diagram. */
export async function drawDiagram(code: string, theme: Theme): Promise<string> {
  const mermaid = await loadMermaid()
  const color = COLORS[theme]
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'stricter',
    theme: 'base',
    darkMode: theme === 'dark',
    fontFamily: "'Instrument Sans Variable', ui-sans-serif, system-ui, sans-serif",
    themeVariables: {
      background: color.canvas,
      primaryColor: color.box,
      primaryTextColor: color.ink,
      primaryBorderColor: color.line,
      secondaryColor: color.canvas,
      tertiaryColor: color.canvas,
      lineColor: color.muted,
      textColor: color.ink,
      noteBkgColor: color.box,
      noteTextColor: color.ink,
      fontSize: '14px',
    },
  })
  let source = code
  try {
    await mermaid.parse(source)
  } catch {
    source = quoteLabels(code)
    await mermaid.parse(source)
  }
  const { svg } = await mermaid.render(`diagram-${++counter}`, source)
  drawnDiagrams.set(`${theme}:${code}`, svg)
  return svg
}
