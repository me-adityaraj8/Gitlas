import { describe, expect, it } from 'vitest'

import { ancestorFolders, buildTree } from './fileTree'

describe('file tree', () => {
  it('puts folders before files, each sorted by name', () => {
    const tree = buildTree(['b.py', 'src/z.py', 'src/lib/a.py', 'A.md', 'docs/x.md'])
    expect(tree.map((node) => node.name)).toEqual(['docs', 'src', 'A.md', 'b.py'])
    const src = tree[1]
    expect(src.children.map((node) => node.path)).toEqual(['src/lib', 'src/z.py'])
    expect(src.children[0].children[0]).toMatchObject({ path: 'src/lib/a.py', isFolder: false })
  })

  it('lists the folders that contain a path', () => {
    expect(ancestorFolders('a/b/c.py')).toEqual(['a', 'a/b'])
    expect(ancestorFolders('c.py')).toEqual([])
  })
})
