import { describe, expect, it } from 'vitest'

import { fileFinder, mentionBefore, readNotes, starterLines, toggleMark, toggleQuestion, toggleTodo } from './notes'

const find = fileFinder(['src/app.py', 'src/cli.py', 'docs/cli.py', 'Makefile'])

describe('readNotes', () => {
  it('tells headings, to-dos and questions apart', () => {
    const kinds = readNotes('# Start\n- [ ] read\n- [x] ran it\nWhy two caches?\nplain\n?', find).map(
      (line) => line.kind,
    )
    expect(kinds).toEqual(['heading', 'todo', 'done', 'question', 'text', 'text'])
  })

  it('finds files by path, or by name when only one file has it', () => {
    const [line] = readNotes('See src/cli.py, (app.py). Not cli.py or https://x.dev/app.py', find)
    expect(line.parts.filter((part) => part.path)).toEqual([
      { text: 'src/cli.py', path: 'src/cli.py' },
      { text: 'app.py', path: 'src/app.py' },
    ])
    expect(line.parts.map((part) => part.text).join('')).toBe(
      'See src/cli.py, (app.py). Not cli.py or https://x.dev/app.py',
    )
  })

  it('shows a line without its marks', () => {
    const [line] = readNotes('- How does it start?', find)
    expect([line.mark, line.plain]).toEqual(['- ', 'How does it start?'])
  })
})

describe('editing', () => {
  it('ticks and unticks one to-do', () => {
    expect(toggleTodo('- [ ] a\n- [ ] b', 1)).toBe('- [ ] a\n- [x] b')
    expect(toggleTodo('- [x] a', 0)).toBe('- [ ] a')
  })

  it('swaps one mark for another', () => {
    expect(toggleMark('# Start', '- [ ] ')).toBe('- [ ] Start')
    expect(toggleMark('- [ ] Start', '- [ ] ')).toBe('Start')
  })

  it('turns a line into a question and back', () => {
    expect(toggleQuestion('Why two caches ')).toBe('Why two caches?')
    expect(toggleQuestion('Why two caches?')).toBe('Why two caches')
  })

  it('sees an @ mention only right before the cursor', () => {
    expect(mentionBefore('see @src/a', 10)).toBe('src/a')
    expect(mentionBefore('@', 1)).toBe('')
    expect(mentionBefore('me@example', 10)).toBeNull()
    expect(mentionBefore('see @app.py now', 15)).toBeNull()
  })
})

it('starts a page from what the repository contains', () => {
  const insights = {
    entry_points: [
      { path: 'README.md', reason: 'creates the Flask app' },
      { path: 'src/main.py', reason: 'conventional entry file name' },
      { path: 'src/app.py', reason: 'creates the Flask app' },
    ],
  } as Parameters<typeof starterLines>[0]
  expect(starterLines(insights, ['Q1?', 'Q2?', 'Q3?', 'Q4?'])).toEqual([
    '- [ ] Read src/app.py, which creates the Flask app',
    'Q1?',
    'Q2?',
    'Q3?',
  ])
  expect(starterLines(null, [])).toEqual([])
})
