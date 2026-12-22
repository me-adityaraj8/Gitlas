/**
 * Loads Mermaid, the diagram library, and draws diagrams with it.
 *
 * - Mermaid is large, so it is downloaded only when a diagram needs it, or a
 *   little earlier, in idle time (WikiView calls loadMermaid()).
 * - Diagrams are written by the model, so they are drawn with securityLevel
 *   "stricter": no scripts, no click handlers, relative links only.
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

// Diagram ke text ko check karke chune hue theme ke rangon mein SVG banata hai aur cache mein rakhta
// hai, taaki page pe wapas aane pe turant dikhe. Text galat ho toh reject karta hai, phir UI code
// dikha deta hai.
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
  await mermaid.parse(code)
  const { svg } = await mermaid.render(`diagram-${++counter}`, code)
  drawnDiagrams.set(`${theme}:${code}`, svg)
  return svg
}
