/**
 * Data fetching with TanStack Query. Each hook names one piece of server data;
 * the query key is how the cache knows when two components want the same data.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from './api'
import type {
  Architecture,
  Conversation,
  ConversationSummary,
  Exchange,
  FileContent,
  Guide,
  Health,
  RepoFile,
  Repository,
  RepositoryDetail,
  SearchMode,
  SearchResponse,
  Usage,
  Wiki,
  WikiSummary,
} from './types'
import { isWriting } from './wiki'

const isWorking = (repo?: Repository) => repo?.status === 'queued' || repo?.status === 'indexing'

/** Is the API up, and which AI features does the server have keys for? */
export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: async (): Promise<Health> => {
      try {
        return await api<Health>('/api/health')
      } catch (error) {
        // 503 means the API answered but its database did not.
        if (error instanceof ApiError && error.status === 503) {
          return { status: 'degraded', database: 'down', semantic_search: false, assistant: false }
        }
        throw error
      }
    },
    refetchInterval: 30_000,
    retry: false,
  })
}

export function useRepositories() {
  return useQuery({
    queryKey: ['repositories'],
    queryFn: () => api<Repository[]>('/api/repositories'),
    // While any repository is indexing, poll so its progress stays current.
    refetchInterval: (query) => (query.state.data?.some(isWorking) ? 2_000 : false),
  })
}

export function useRepository(id: number) {
  return useQuery({
    queryKey: ['repository', id],
    queryFn: () => api<RepositoryDetail>(`/api/repositories/${id}`),
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: (query) => (isWorking(query.state.data) ? 1_500 : false),
  })
}

export function useAddRepository() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (url: string) =>
      api<Repository>('/api/repositories', { method: 'POST', body: { url } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['repositories'] })
      queryClient.invalidateQueries({ queryKey: ['usage'] })
    },
  })
}

export function useReindex(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<Repository>(`/api/repositories/${id}/reindex`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['repository', id] })
      queryClient.invalidateQueries({ queryKey: ['repositories'] })
    },
  })
}

export function useDeleteRepository() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/repositories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['repositories'] })
      queryClient.invalidateQueries({ queryKey: ['usage'] })
    },
  })
}

export function useSaveNotes(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (notes: string) =>
      api<RepositoryDetail>(`/api/repositories/${id}/notes`, { method: 'PUT', body: { notes } }),
    onSuccess: (repo) => queryClient.setQueryData(['repository', id], repo),
  })
}

export function useFiles(repoId: number, enabled = true) {
  return useQuery({
    queryKey: ['files', repoId],
    queryFn: () => api<RepoFile[]>(`/api/repositories/${repoId}/files`),
    enabled,
    staleTime: 60_000,
  })
}

export function useFile(repoId: number, path: string | null) {
  return useQuery({
    queryKey: ['file', repoId, path],
    queryFn: () =>
      api<FileContent>(
        `/api/repositories/${repoId}/files/content?path=${encodeURIComponent(path ?? '')}`,
      ),
    enabled: Boolean(path),
    staleTime: 60_000,
  })
}

export function useArchitecture(repoId: number, enabled = true) {
  return useQuery({
    queryKey: ['architecture', repoId],
    queryFn: () => api<Architecture>(`/api/repositories/${repoId}/architecture`),
    enabled,
  })
}

export function useSearch(repoId: number, query: string, mode: SearchMode) {
  const params = new URLSearchParams({ q: query, mode })
  return useQuery({
    queryKey: ['search', repoId, query, mode],
    queryFn: () => api<SearchResponse>(`/api/repositories/${repoId}/search?${params}`),
    enabled: query.trim().length > 0,
    placeholderData: keepPreviousData, // keep old results visible while the next search runs
  })
}

export function useGuide(repoId: number, enabled = true) {
  return useQuery({
    queryKey: ['guide', repoId],
    queryFn: async () => {
      try {
        return await api<Guide>(`/api/repositories/${repoId}/guide`)
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null // none yet
        throw error
      }
    },
    enabled,
  })
}

export function useGenerateGuide(repoId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<Guide>(`/api/repositories/${repoId}/guide`, { method: 'POST' }),
    onSuccess: (guide) => {
      queryClient.setQueryData(['guide', repoId], guide)
      queryClient.invalidateQueries({ queryKey: ['usage'] })
    },
  })
}

export function useSuggestions(repoId: number, enabled = true) {
  return useQuery({
    queryKey: ['suggestions', repoId],
    queryFn: () => api<string[]>(`/api/repositories/${repoId}/suggestions`),
    enabled,
  })
}

export function useUsage() {
  return useQuery({ queryKey: ['usage'], queryFn: () => api<Usage>('/api/usage') })
}

export function useConversations(repoId: number) {
  return useQuery({
    queryKey: ['conversations', repoId],
    queryFn: () => api<ConversationSummary[]>(`/api/conversations?repository_id=${repoId}`),
  })
}

export function useConversation(id: number | null) {
  return useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api<Conversation>(`/api/conversations/${id}`),
    enabled: id !== null,
  })
}

/** Ask a question: starts a conversation when there is none yet. */
export function useAsk(repoId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ conversationId, question }: { conversationId: number | null; question: string }) =>
      conversationId === null
        ? api<Exchange>('/api/conversations', {
            method: 'POST',
            body: { repository_id: repoId, question },
          })
        : api<Exchange>(`/api/conversations/${conversationId}/messages`, {
            method: 'POST',
            body: { question },
          }),
    onSuccess: (exchange) => {
      queryClient.setQueryData<Conversation>(['conversation', exchange.conversation.id], (old) => ({
        ...exchange.conversation,
        messages: [...(old?.messages ?? []), exchange.question, exchange.answer],
      }))
      queryClient.invalidateQueries({ queryKey: ['conversations', repoId] })
      queryClient.invalidateQueries({ queryKey: ['usage'] })
    },
  })
}

export function useDeleteConversation(repoId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/conversations/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['conversations', repoId] }),
  })
}

/** A wiki, or null when there is none (the API answers 404). */
async function wikiOrNull(path: string): Promise<Wiki | null> {
  try {
    return await api<Wiki>(path)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

const repoWikiQuery = (repoId: number) => ({
  queryKey: ['wiki', repoId],
  queryFn: () => wikiOrNull(`/api/repositories/${repoId}/wiki`),
  staleTime: 30_000,
})

/** The repository's own wiki. Polled while it is being written, so pages appear live. */
export function useRepoWiki(repoId: number) {
  return useQuery({
    ...repoWikiQuery(repoId),
    refetchInterval: (query) => (isWriting(query.state.data) ? 2_000 : false),
  })
}

/** Load the wiki before its tab is opened (on hover or focus), so it shows at once. */
export function usePrefetchRepoWiki() {
  const queryClient = useQueryClient()
  return (repoId: number) => void queryClient.prefetchQuery(repoWikiQuery(repoId))
}

export function useWriteWiki(repoId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<Wiki>(`/api/repositories/${repoId}/wiki`, { method: 'POST' }),
    onSuccess: (wiki) => queryClient.setQueryData(['wiki', repoId], wiki),
  })
}

const publicWikiQuery = (owner: string, name: string) => ({
  queryKey: ['public-wiki', owner.toLowerCase(), name.toLowerCase()],
  queryFn: () => wikiOrNull(`/api/wikis/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`),
  staleTime: 60_000,
})

/**
 * Anyone's wiki, by GitHub name. The whole wiki comes in one response, so moving
 * between its pages needs no request at all.
 */
export function usePublicWiki(owner: string, name: string) {
  return useQuery({
    ...publicWikiQuery(owner, name),
    refetchInterval: (query) => (isWriting(query.state.data) ? 3_000 : false),
  })
}

/** Load a public wiki before its link is clicked (on hover or focus). */
export function usePrefetchPublicWiki() {
  const queryClient = useQueryClient()
  return (owner: string, name: string) =>
    void queryClient.prefetchQuery(publicWikiQuery(owner, name))
}

export function usePublicWikis() {
  return useQuery({
    queryKey: ['wikis'],
    queryFn: () => api<WikiSummary[]>('/api/wikis'),
    staleTime: 60_000,
  })
}

