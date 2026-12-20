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

/** Diagram source -> its SVG markup, for diagrams already drawn. */
export const drawnDiagrams = new Map<string, string>()

let library: Promise<Mermaid> | null = null
let counter = 0

// Mermaid library ko sirf zarurat pe ek hi baar download karta hai aur app ke rangon aur sabse
// strict security ke saath set karta hai. Library badi hai, isliye main bundle mein nahi rakhi.
export function loadMermaid(): Promise<Mermaid> {
  library ??= import('mermaid').then(async ({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'stricter',
      theme: 'base',
      darkMode: true,
      fontFamily: "'Recursive Variable', ui-sans-serif, system-ui, sans-serif",
      // The app's own colors (see @theme in index.css).
      themeVariables: {
        background: '#1d2027',
        primaryColor: '#232731',
        primaryTextColor: '#e6e8ee',
        primaryBorderColor: '#3a3f4b',
        secondaryColor: '#1d2027',
        tertiaryColor: '#1d2027',
        lineColor: '#a3a9b6',
        textColor: '#e6e8ee',
        noteBkgColor: '#2c303a',
        noteTextColor: '#e6e8ee',
        fontSize: '14px',
      },
    })
    // Labels are measured with the page font, so wait until it has loaded.
    await document.fonts?.ready
    return mermaid
  })
  return library
}

// Diagram ke text ko check karke SVG banata hai aur cache mein rakhta hai, taaki page pe wapas aane
// pe diagram turant dikhe. Text galat ho toh reject karta hai, phir UI code dikha deta hai.
/** Draw a diagram to SVG markup. Rejects when the text isn't a valid diagram. */
export async function drawDiagram(code: string): Promise<string> {
  const mermaid = await loadMermaid()
  await mermaid.parse(code)
  const { svg } = await mermaid.render(`diagram-${++counter}`, code)
  drawnDiagrams.set(code, svg)
  return svg
}
