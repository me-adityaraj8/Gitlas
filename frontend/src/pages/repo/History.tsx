/** Saved conversations about this repository. */
import { MessageSquareText, SquarePen, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Button, ButtonLink, EmptyState, ErrorNotice, PageHeader, PageLoader } from '../../components/ui'
import { relativeTime } from '../../lib/format'
import { useConversations, useDeleteConversation } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { repoPath } from '../../lib/repoPages'

// Is repo ke saare saved conversations, naye pehle. Click karke purani baat dobara khol sakte ho;
// delete do-step mein hota hai (pehle "Delete", phir confirm), taaki galti se na mite.
export function History() {
  const repo = useRepo()
  const conversations = useConversations(repo.id)
  const remove = useDeleteConversation(repo.id)
  const [confirming, setConfirming] = useState<number | null>(null)
  const askPath = repoPath(repo.id, 'ask')

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <PageHeader
        title="Conversations"
        actions={
          <ButtonLink to={askPath} variant="primary">
            <SquarePen className="size-4" aria-hidden="true" />
            New conversation
          </ButtonLink>
        }
      >
        Questions you&apos;ve asked about {repo.full_name}, most recent first.
      </PageHeader>

      <div className="mt-8">
        {conversations.isPending ? (
          <PageLoader label="Loading conversations" />
        ) : conversations.isError ? (
          <ErrorNotice error={conversations.error} onRetry={() => void conversations.refetch()} />
        ) : conversations.data.length === 0 ? (
          <EmptyState
            icon={<MessageSquareText className="size-5" aria-hidden="true" />}
            title="No conversations yet"
            action={<ButtonLink to={askPath}>Ask a question</ButtonLink>}
          >
            Conversations are saved here, so you can come back to an answer and ask follow-ups.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-hairline rounded-lg border border-hairline">
            {conversations.data.map((conversation) => (
              <li key={conversation.id} className="flex items-center gap-4 px-4 py-3">
                <Link to={`${askPath}?c=${conversation.id}`} className="min-w-0 flex-1 hover:underline">
                  <span className="block truncate text-[15px]">{conversation.title}</span>
                  <span className="text-[13px] text-mist-faint">
                    {relativeTime(conversation.updated_at)}
                  </span>
                </Link>
                {confirming === conversation.id ? (
                  <span className="flex items-center gap-2">
                    <Button
                      variant="danger"
                      className="h-8"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(conversation.id)}
                    >
                      Delete
                    </Button>
                    <Button variant="ghost" className="h-8" onClick={() => setConfirming(null)}>
                      Keep
                    </Button>
                  </span>
                ) : (
                  <Button
                    variant="ghost"
                    className="h-8 px-2"
                    onClick={() => setConfirming(conversation.id)}
                    title="Delete conversation"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span className="sr-only">Delete “{conversation.title}”</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {remove.isError && <ErrorNotice error={remove.error} className="mt-4" />}
      </div>
    </div>
  )
}
