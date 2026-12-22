/** Syntax highlighting setup: a colour theme and a map from our language names to Prism's. */
import type { PrismTheme } from 'prism-react-renderer'

/*
  Token colours come from the --code-* variables in index.css, so code follows the
  light or dark theme. The accent colour is deliberately absent: it is reserved for
  highlighted (cited, matched, selected) lines.
*/
export const codeTheme: PrismTheme = {
  plain: { color: 'var(--code-text)', backgroundColor: 'transparent' },
  styles: [
    {
      types: ['comment', 'prolog', 'doctype', 'cdata'],
      style: { color: 'var(--code-comment)', fontStyle: 'italic' },
    },
    { types: ['keyword', 'selector', 'important', 'atrule', 'rule'], style: { color: 'var(--code-keyword)' } },
    {
      types: ['string', 'char', 'attr-value', 'regex', 'inserted', 'template-string'],
      style: { color: 'var(--code-string)' },
    },
    { types: ['function', 'function-variable', 'method'], style: { color: 'var(--code-function)' } },
    { types: ['class-name', 'maybe-class-name', 'namespace'], style: { color: 'var(--code-type)' } },
    { types: ['number', 'boolean', 'constant', 'symbol'], style: { color: 'var(--code-number)' } },
    { types: ['operator', 'punctuation'], style: { color: 'var(--code-punctuation)' } },
    { types: ['tag'], style: { color: 'var(--code-tag)' } },
    { types: ['attr-name', 'property', 'property-access'], style: { color: 'var(--code-property)' } },
    { types: ['builtin', 'decorator'], style: { color: 'var(--code-type)' } },
    { types: ['deleted'], style: { color: 'var(--code-tag)' } },
    { types: ['title', 'bold'], style: { color: 'var(--code-text)', fontWeight: '600' } },
    { types: ['italic'], style: { fontStyle: 'italic' } },
    { types: ['url'], style: { color: 'var(--code-function)', textDecorationLine: 'underline' } },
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
