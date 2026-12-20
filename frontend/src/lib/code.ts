/** Syntax highlighting setup: a colour theme and a map from our language names to Prism's. */
import type { PrismTheme } from 'prism-react-renderer'

/*
  Muted token colours that sit on graphite. Amber is deliberately absent:
  it is reserved for highlighted (cited, matched, selected) lines.
*/
export const codeTheme: PrismTheme = {
  plain: { color: '#d5d9e2', backgroundColor: 'transparent' },
  styles: [
    {
      types: ['comment', 'prolog', 'doctype', 'cdata'],
      style: { color: '#7b8292', fontStyle: 'italic' },
    },
    { types: ['keyword', 'selector', 'important', 'atrule', 'rule'], style: { color: '#c4a8f3' } },
    {
      types: ['string', 'char', 'attr-value', 'regex', 'inserted', 'template-string'],
      style: { color: '#9dcfa5' },
    },
    { types: ['function', 'function-variable', 'method'], style: { color: '#8fbcf7' } },
    { types: ['class-name', 'maybe-class-name', 'namespace'], style: { color: '#8fd3cf' } },
    { types: ['number', 'boolean', 'constant', 'symbol'], style: { color: '#f0a58e' } },
    { types: ['operator', 'punctuation'], style: { color: '#8e95a4' } },
    { types: ['tag'], style: { color: '#e9a0b6' } },
    { types: ['attr-name', 'property', 'property-access'], style: { color: '#aac7e9' } },
    { types: ['builtin', 'decorator'], style: { color: '#8fd3cf' } },
    { types: ['deleted'], style: { color: '#f08a7e' } },
    { types: ['title', 'bold'], style: { color: '#e6e8ee', fontWeight: '600' } },
    { types: ['italic'], style: { fontStyle: 'italic' } },
    { types: ['url'], style: { color: '#8fbcf7', textDecorationLine: 'underline' } },
  ],
}

/** Our language names (backend/app/file_filter.py) and common fence names -> Prism grammars. */
const PRISM_LANGUAGES: Record<string, string> = {
  python: 'python',
  py: 'python',
  javascript: 'javascript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  typescript: 'typescript',
  ts: 'typescript',
  tsx: 'tsx',
  json: 'json',
  markdown: 'markdown',
  md: 'markdown',
  go: 'go',
  rust: 'rust',
  rs: 'rust',
  c: 'c',
  cpp: 'cpp',
  swift: 'swift',
  kotlin: 'kotlin',
  yaml: 'yaml',
  yml: 'yaml',
  graphql: 'graphql',
  sql: 'sql',
  css: 'css',
  scss: 'css',
  html: 'markup',
  xml: 'markup',
  vue: 'markup',
  svelte: 'markup',
  // No bundled grammar for these; the C-like one still colours keywords, strings and comments.
  java: 'clike',
  csharp: 'clike',
  php: 'clike',
  scala: 'clike',
  protobuf: 'clike',
}

// Hamari language ke naam (aur .tsx/.jsx path) ko Prism ki grammar ke naam mein badalta hai. Syntax
// highlighting sahi rang isi se lagata hai; anjaan language ho toh plain.
export function prismLanguage(language: string, path = ''): string {
  if (path.endsWith('.tsx')) return 'tsx'
  if (path.endsWith('.jsx')) return 'jsx'
  return PRISM_LANGUAGES[language.toLowerCase()] ?? 'plain'
}
