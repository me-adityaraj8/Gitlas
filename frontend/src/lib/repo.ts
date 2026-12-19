/** Helpers about a repository's indexing state, shared by the dashboard and the overview. */
import { useOutletContext } from 'react-router'
import type { Repository, RepositoryDetail } from './types'

export const STAGES = [
  { id: 'fetching', label: 'Reading repository details' },
  { id: 'downloading', label: 'Downloading a snapshot' },
  { id: 'processing', label: 'Splitting files into chunks' },
  { id: 'embedding', label: 'Creating embeddings for semantic search' },
] as const

export function isWorking(repo: Repository): boolean {
  return repo.status === 'queued' || repo.status === 'indexing'
}

/** A rough 0..1 progress value: each stage owns a slice of the bar. */
export function indexingProgress(repo: Repository): number {
  const ratio = (done: number, total: number) => (total > 0 ? Math.min(1, done / total) : 0)
  switch (repo.stage) {
    case 'fetching':
      return 0.04
    case 'downloading':
      return 0.12
    case 'processing':
      return 0.2 + 0.5 * ratio(repo.files_indexed, repo.files_total)
    case 'embedding':
      return 0.7 + 0.3 * ratio(repo.chunks_embedded, repo.chunks_total)
    default:
      return repo.status === 'ready' ? 1 : 0
  }
}

export function stageLabel(repo: Repository): string {
  if (repo.status === 'queued') return 'Waiting to start'
  return STAGES.find((stage) => stage.id === repo.stage)?.label ?? 'Starting'
}

/** The repository loaded by RepoLayout, available to every page inside it. */
export function useRepo(): RepositoryDetail {
  return useOutletContext<RepositoryDetail>()
}
