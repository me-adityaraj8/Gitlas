/**
 * Data fetching with TanStack Query. Each hook names one piece of server data;
 * the query key is how the cache knows when two components want the same data.
 */
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from './api'
import type {
  Architecture,
  Graph,
  GraphFile,
  Conversation,
  ConversationSummary,
  Exchange,
  FileContent,
  FirstIssues,
  Guide,
  Health,
  PullRequest,
  PullSummary,
  RepoFile,
  Repository,
  RepositoryDetail,
  SearchMode,
  SearchResponse,
  Timeline,
  Usage,
  Wiki,
  WikiSummary,
  McpKeyStatus,
} from './types'
import { isWriting } from './wiki'

// Batata hai ki repo abhi queue mein hai ya index ho raha hai. Isi se decide hota hai ki data baar
// baar poll karna hai ya nahi.
const isWorking = (repo?: Repository) => repo?.status === 'queued' || repo?.status === 'indexing'

// /api/health ko har 30 second check karta hai: API chal raha hai, DB up hai, aur kaunse AI
// features on hain. 503 ko error nahi, "degraded" state maanta hai, taaki UI saaf message dikha
// sake.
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
          return {
            status: 'degraded',
            database: 'down',
            semantic_search: false,
            assistant: false,
            sign_in_with: [],
          }
        }
        throw error
      }
    },
    refetchInterval: 30_000,
    retry: false,
  })
}

// User ke saare repos laata hai. Koi repo index ho raha ho toh har 2 second dobara laata hai, taaki
// dashboard pe progress live dikhe.
export function useRepositories() {
  return useQuery({
    queryKey: ['repositories'],
    queryFn: () => api<Repository[]>('/api/repositories'),
    // While any repository is indexing, poll so its progress stays current.
    refetchInterval: (query) => (query.state.data?.some(isWorking) ? 2_000 : false),
  })
}

// Ek repo ki poori details laata hai, aur indexing chal rahi ho toh har 1.5 second poll karta hai.
// Galat id pe request hi nahi bhejta.
export function useRepository(id: number) {
  return useQuery({
    queryKey: ['repository', id],
    queryFn: () => api<RepositoryDetail>(`/api/repositories/${id}`),
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: (query) => (isWorking(query.state.data) ? 1_500 : false),
  })
}

// Naya repo add karne ki mutation. Kaamyaab hone pe repos aur usage ka cache purana (invalidate)
// karta hai, taaki list aur limits turant update hon.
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

// Repo ko dobara index karne ki mutation; baad mein us repo aur list ka cache refresh karwata hai.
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

// Repo delete karne ki mutation. Repo ko list se turant hata deta hai taaki uski sheet pe dobara click
// na ho, phir list aur usage refresh karwata hai.
export function useDeleteRepository() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/repositories/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      queryClient.setQueryData<Repository[]>(['repositories'], (repos) => repos?.filter((repo) => repo.id !== id))
      queryClient.invalidateQueries({ queryKey: ['repositories'] })
      queryClient.invalidateQueries({ queryKey: ['usage'] })
    },
  })
}

// Repo ke notes save karne ki mutation. Server ka lautaya repo seedha cache mein daal deta hai,
// dobara fetch ki zarurat nahi.
export function useSaveNotes(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (notes: string) =>
      api<RepositoryDetail>(`/api/repositories/${id}/notes`, { method: 'PUT', body: { notes } }),
    onSuccess: (repo) => queryClient.setQueryData(['repository', id], repo),
  })
}

// Repo ki files ki list laata hai (1 minute tak fresh maani jaati hai). File explorer ka tree isi
// se banta hai.
export function useFiles(repoId: number, enabled = true) {
  return useQuery({
    queryKey: ['files', repoId],
    queryFn: () => api<RepoFile[]>(`/api/repositories/${repoId}/files`),
    enabled,
    staleTime: 60_000,
  })
}

// Ek file ka content, imports aur GitHub link laata hai. Path na ho toh request nahi bhejta.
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

// Architecture page ka data laata hai: most imported files, folder links aur packages.
export function useArchitecture(repoId: number, enabled = true) {
  return useQuery({
    queryKey: ['architecture', repoId],
    queryFn: () => api<Architecture>(`/api/repositories/${repoId}/architecture`),
    enabled,
  })
}

// Map page ka poora import graph ek request mein laata hai. Key mein commit hai, isliye re-index ke
// baad naya graph aata hai; ussi commit ke liye dobara fetch ki zarurat nahi.
export function useGraph(repoId: number, commitSha: string | null, enabled = true) {
  return useQuery({
    queryKey: ['graph', repoId, commitSha],
    queryFn: () => api<Graph>(`/api/repositories/${repoId}/graph`),
    enabled,
    staleTime: Infinity,
  })
}

// Search ki request bhejta hai jab query khaali na ho. Nayi search chalte waqt purane results
// dikhte rehte hain (keepPreviousData), taaki screen jhapke nahi.
export function useSearch(repoId: number, query: string, mode: SearchMode) {
  const params = new URLSearchParams({ q: query, mode })
  return useQuery({
    queryKey: ['search', repoId, query, mode],
    queryFn: () => api<SearchResponse>(`/api/repositories/${repoId}/search?${params}`),
    enabled: query.trim().length > 0,
    placeholderData: keepPreviousData, // keep old results visible while the next search runs
  })
}

// Repo ka onboarding guide laata hai; abhi bana na ho (404) toh error ki jagah null deta hai.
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

// Model se guide likhwane ki mutation; naya guide cache mein daalta hai aur usage refresh karta hai
// kyunki ek sawaal kharch hua.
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

// Assistant ke shuruaati sawaal laata hai.
export function useSuggestions(repoId: number, enabled = true) {
  return useQuery({
    queryKey: ['suggestions', repoId],
    queryFn: () => api<string[]>(`/api/repositories/${repoId}/suggestions`),
    enabled,
  })
}

// Aaj ke sawaal aur repo limits laata hai, dashboard pe dikhane ke liye.
export function useUsage() {
  return useQuery({ queryKey: ['usage'], queryFn: () => api<Usage>('/api/usage') })
}

// Ek repo ki saari conversations ki list laata hai, History page ke liye.
export function useConversations(repoId: number) {
  return useQuery({
    queryKey: ['conversations', repoId],
    queryFn: () => api<ConversationSummary[]>(`/api/conversations?repository_id=${repoId}`),
  })
}

// Ek conversation aur uske messages laata hai; id na ho toh kuch nahi.
export function useConversation(id: number | null) {
  return useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api<Conversation>(`/api/conversations/${id}`),
    enabled: id !== null,
  })
}

// Sawaal bhejne ki mutation: pehla sawaal ho toh nayi conversation banata hai, warna follow-up.
// Jawab aate hi sawaal aur jawab cache mein jod deta hai, taaki chat turant dikhe.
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

// Conversation delete karne ki mutation; baad mein us repo ki list refresh karta hai.
export function useDeleteConversation(repoId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/conversations/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['conversations', repoId] }),
  })
}

// Wiki laata hai; 404 ho toh null (matlab abhi wiki nahi bani), baaki errors aage bhejta hai.
/** A wiki, or null when there is none (the API answers 404). */
async function wikiOrNull(path: string): Promise<Wiki | null> {
  try {
    return await api<Wiki>(path)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

// Repo ki wiki ki query settings ek jagah: key, fetch function aur staleTime. useRepoWiki aur
// prefetch dono yahi use karte hain, taaki cache ek hi rahe.
const repoWikiQuery = (repoId: number) => ({
  queryKey: ['wiki', repoId],
  queryFn: () => wikiOrNull(`/api/repositories/${repoId}/wiki`),
  staleTime: 30_000,
})

// Repo ki apni wiki laata hai, aur jab tak likhi ja rahi hai har 2 second poll karta hai, taaki
// pages bharte hue dikhein.
/** The repository's own wiki. Polled while it is being written, so pages appear live. */
export function useRepoWiki(repoId: number) {
  return useQuery({
    ...repoWikiQuery(repoId),
    refetchInterval: (query) => (isWriting(query.state.data) ? 2_000 : false),
  })
}

// Wiki tab pe hover ya focus hote hi wiki pehle se laa leta hai, taaki click karte hi turant khule.
/** Load the wiki before its tab is opened (on hover or focus), so it shows at once. */
export function usePrefetchRepoWiki() {
  const queryClient = useQueryClient()
  return (repoId: number) => void queryClient.prefetchQuery(repoWikiQuery(repoId))
}

// Wiki likhna shuru karne ki mutation; server ka lautaya wiki (queued) cache mein daalta hai, phir
// useRepoWiki poll karta hai.
export function useWriteWiki(repoId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<Wiki>(`/api/repositories/${repoId}/wiki`, { method: 'POST' }),
    onSuccess: (wiki) => queryClient.setQueryData(['wiki', repoId], wiki),
  })
}

// Wiki ko share ya private karne ki mutation. Server ka naya jawaab cache mein daalta hai, aur us
// repo ki public copy hata deta hai taaki public page purani haalat na dikhaye.
export function useShareWiki(repoId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (shared: boolean) =>
      api<Wiki>(`/api/repositories/${repoId}/wiki/sharing`, { method: 'PUT', body: { shared } }),
    onSuccess: (wiki) => {
      queryClient.setQueryData(['wiki', repoId], wiki)
      queryClient.removeQueries({ queryKey: ['public-wiki'] })
    },
  })
}

// Public wiki ki query settings ek jagah: owner/name lowercase key mein, taaki "Express" aur
// "express" ek hi cache use karein.
const publicWikiQuery = (owner: string, name: string) => ({
  queryKey: ['public-wiki', owner.toLowerCase(), name.toLowerCase()],
  queryFn: () => wikiOrNull(`/api/wikis/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`),
  staleTime: 60_000,
})

// Share ki hui wiki owner/name se laata hai. Poori wiki ek response mein aati hai, isliye pages
// badalne pe koi request nahi jaati; likhi ja rahi ho toh har 3 second poll.
/**
 * A shared wiki, by GitHub name. The whole wiki comes in one response, so moving
 * between its pages needs no request at all.
 */
export function usePublicWiki(owner: string, name: string) {
  return useQuery({
    ...publicWikiQuery(owner, name),
    refetchInterval: (query) => (isWriting(query.state.data) ? 3_000 : false),
  })
}

// Public wiki ke link pe hover ya focus hote hi wiki pehle se laa leta hai, taaki click pe page
// turant khule.
/** Load a public wiki before its link is clicked (on hover or focus). */
export function usePrefetchPublicWiki() {
  const queryClient = useQueryClient()
  return (owner: string, name: string) =>
    void queryClient.prefetchQuery(publicWikiQuery(owner, name))
}

// Example wikis ki list laata hai, landing page ke liye.
export function useExampleWikis() {
  return useQuery({
    queryKey: ['wikis'],
    queryFn: () => api<WikiSummary[]>('/api/wikis'),
    staleTime: 60_000,
  })
}

// Repo ke khule pull requests ki list, taaki link dhoondhe bina ek chun sako.
export function usePulls(repoId: number, enabled = true) {
  return useQuery({
    queryKey: ['pulls', repoId],
    queryFn: () => api<PullSummary[]>(`/api/repositories/${repoId}/pulls`),
    enabled,
    staleTime: 60_000,
  })
}

// Ek pull request aur uski badli hui files laata hai. Number na ho toh request nahi bhejta.
export function usePull(repoId: number, number: number | null) {
  return useQuery({
    queryKey: ['pull', repoId, number],
    queryFn: () => api<PullRequest>(`/api/repositories/${repoId}/pulls/${number}`),
    enabled: number !== null,
    staleTime: 60_000,
  })
}

// Beginners ke liye khule issues aur unki sambhav files laata hai. 5 minute tak wahi list chalti hai:
// GitHub ki search ek minute mein sirf 30 baar chalti hai.
export function useFirstIssues(repoId: number) {
  return useQuery({
    queryKey: ['first-issues', repoId],
    queryFn: () => api<FirstIssues>(`/api/repositories/${repoId}/first-issues`),
    staleTime: 5 * 60_000,
  })
}

// Time travel ke stops aur unka status. Kaam chal raha ho toh har 2 second mein poochta hai, taaki
// versions ek ek karke aate dikhein.
export function useTimeline(repoId: number) {
  return useQuery({
    queryKey: ['timeline', repoId],
    queryFn: () => api<Timeline>(`/api/repositories/${repoId}/timeline`),
    refetchInterval: (query) => (query.state.data?.running ? 2000 : false),
  })
}

// Purane versions padhna shuru karta hai (ya jo fail hue unhe dobara). Jawab seedha cache mein
// jaata hai, jisse polling turant shuru ho jaati hai.
export function useRecordTimeline(repoId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<Timeline>(`/api/repositories/${repoId}/timeline`, { method: 'POST' }),
    onSuccess: (timeline) => client.setQueryData(['timeline', repoId], timeline),
  })
}

// useMoments ke alag alag jawabon ko ek mein jodta hai. Component ke bahar hai, warna har render pe
// naya function banta aur chart bekaar mein dobara banta.
function combineMoments(results: { data?: GraphFile[]; isPending: boolean }[]) {
  return { graphs: results.map((result) => result.data ?? []), isPending: results.some((result) => result.isPending) }
}

// Saare taiyaar moments ke graphs ek saath laata hai, taaki slider kheenchte waqt kisi request ka
// wait na ho. Purana version badalta nahi, isliye dobara kabhi nahi maangte.
export function useMoments(repoId: number, ids: number[]) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: ['moment', repoId, id],
      queryFn: () => api<GraphFile[]>(`/api/repositories/${repoId}/timeline/${id}`),
      staleTime: Infinity,
    })),
    combine: combineMoments,
  })
}

// AI app wale key ki haalat laata hai: bani hai ya nahi aur kab use hui. Panel khula ho tab har 5
// second pe poochta hai, taaki app judte hi "Connected" khud dikh jaaye.
export function useMcpKey() {
  return useQuery({
    queryKey: ['mcp-key'],
    queryFn: () => api<McpKeyStatus>('/api/mcp-key'),
    refetchInterval: (query) => (query.state.data?.created_at ? 5_000 : false),
  })
}

// Naya key banata hai. Asli key sirf isi jawab mein aati hai, isliye use cache mein nahi rakhte.
export function useCreateMcpKey() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ key: string }>('/api/mcp-key', { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['mcp-key'] }),
  })
}

// Key hata deta hai, jisse saari judi hui AI apps disconnect ho jaati hain.
export function useRemoveMcpKey() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>('/api/mcp-key', { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['mcp-key'] }),
  })
}
