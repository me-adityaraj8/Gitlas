/** A collapsible folder tree built from the flat list of indexed file paths. */
import { ChevronRight, FileCode, Folder, FolderOpen } from 'lucide-react'
import { useMemo, useState } from 'react'

import { ancestorFolders, buildTree } from '../lib/fileTree'
import type { TreeNode } from '../lib/fileTree'

type Props = {
  paths: string[]
  selected: string | null
  onSelect: (path: string) => void
}

// File explorer ka khulne-band hone wala folder tree. Citation ya search result se koi file khule
// toh uske folders apne aap khul jaate hain, taaki file dikhe.
export function FileTree({ paths, selected, onSelect }: Props) {
  const tree = useMemo(() => buildTree(paths), [paths])
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const [unfoldedFor, setUnfoldedFor] = useState<string | null>(null)

  // Opening a file from a link (a citation, a search result) unfolds its folders.
  // This runs while rendering, React's pattern for state that follows a prop.
  if (selected && selected !== unfoldedFor) {
    setUnfoldedFor(selected)
    setOpen((current) => new Set([...current, ...ancestorFolders(selected)]))
  }

  // Folder ko khola ho toh band, band ho toh khol deta hai (open folders ka set update karke).
  function toggle(path: string) {
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  // Tree ko recursively render karta hai: folder ke liye khulne wala button aur uske bachche, file
  // ke liye select karne wala button. depth se har level thoda andar dikhta hai.
  function renderNodes(nodes: TreeNode[], depth: number) {
    return nodes.map((node) => {
      const indent = { paddingLeft: `${depth * 14 + 8}px` }
      if (node.isFolder) {
        const isOpen = open.has(node.path)
        return (
          <li key={`d:${node.path}`}>
            <button
              type="button"
              onClick={() => toggle(node.path)}
              aria-expanded={isOpen}
              style={indent}
              className="flex w-full items-center gap-1.5 rounded py-1 pr-2 text-left text-[13px] text-mist-muted hover:bg-slate-raised hover:text-mist"
            >
              <ChevronRight
                className={`size-3.5 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`}
                aria-hidden="true"
              />
              {isOpen ? (
                <FolderOpen className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Folder className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {isOpen && <ul>{renderNodes(node.children, depth + 1)}</ul>}
          </li>
        )
      }
      const isSelected = node.path === selected
      return (
        <li key={`f:${node.path}`}>
          <button
            type="button"
            onClick={() => onSelect(node.path)}
            aria-current={isSelected ? 'true' : undefined}
            style={{ paddingLeft: `${depth * 14 + 28}px` }}
            className={`flex w-full items-center gap-1.5 rounded py-1 pr-2 text-left text-[13px] ${
              isSelected
                ? 'bg-slate-raised text-mist'
                : 'text-mist-muted hover:bg-slate-raised hover:text-mist'
            }`}
          >
            <FileCode className="size-3.5 shrink-0 text-mist-faint" aria-hidden="true" />
            <span className="truncate">{node.name}</span>
          </button>
        </li>
      )
    })
  }

  return <ul className="font-mono">{renderNodes(tree, 0)}</ul>
}
