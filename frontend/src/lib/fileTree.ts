/** Turn a flat list of paths into a folder tree for the file explorer. */

export type TreeNode = {
  name: string
  path: string // full path; for folders, without a trailing slash
  children: TreeNode[] // empty for files
  isFolder: boolean
}

// API ki flat paths list ("a/b/c.py") ko folders aur files ke tree mein badalta hai. File explorer
// ka sidebar isi tree se banta hai.
export function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', children: [], isFolder: true }
  for (const path of paths) {
    const parts = path.split('/')
    let node = root
    parts.forEach((part, index) => {
      const isFolder = index < parts.length - 1
      const childPath = parts.slice(0, index + 1).join('/')
      let child = node.children.find((c) => c.name === part && c.isFolder === isFolder)
      if (!child) {
        child = { name: part, path: childPath, children: [], isFolder }
        node.children.push(child)
      }
      node = child
    })
  }
  sortTree(root)
  return root.children
}

// Tree ko sort karta hai: pehle folders, phir files, dono alphabetical (case ka farak nahi). Har
// level pe khud ko dobara call karta hai.
/** Folders first, then files, each alphabetically (case-insensitive). */
function sortTree(node: TreeNode): void {
  node.children.sort((a, b) =>
    a.isFolder === b.isFolder
      ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      : a.isFolder
        ? -1
        : 1,
  )
  node.children.forEach(sortTree)
}

// Ek file ke saare parent folders deta hai ("a/b/c.py" se ["a", "a/b"]). File kholte waqt tree mein
// ye folders khol diye jaate hain, taaki file dikhe.
/** Every folder that contains `path`, e.g. "a/b/c.py" -> ["a", "a/b"]. */
export function ancestorFolders(path: string): string[] {
  const parts = path.split('/')
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'))
}
