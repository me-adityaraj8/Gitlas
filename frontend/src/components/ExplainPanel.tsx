/**
 * Ask about one file without leaving the map. It uses the same conversations as
 * the Ask tab, so an answer here can be continued there. Opening a reference shows
 * its lines in place of the answer, with a way back.
 */
import { ArrowLeft, ArrowUp, ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'

import { useAsk, useConversation, useHealth, useUsage } from '../lib/queries'
import { repoPath } from '../lib/repoPages'
import type { Citation, Repository } from '../lib/types'
import { useElapsed } from '../lib/useElapsed'
import { EvidenceLabel } from './AnswerMeta'
import { Markdown } from './Markdown'
import { SourcePanel } from './SourcePanel'
import { Button, ErrorNotice, Notice, Spinner } from './ui'

// Map ke side mein "Explain" tab: chuni file ke baare mein taiyaar sawaal, apna sawaal likhne ka box,
// aur jawab. Har file ki apni conversation hai (parent `key={path}` deta hai). Kuch bhi tab tak nahi
// bheja jaata jab tak user khud na pooche, kyunki har sawaal roz ki limit mein ginta hai.
export function ExplainPanel({ repo, path }: { repo: Repository; path: string }) {
  const [conversationId, setConversationId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const [source, setSource] = useState<Citation | null>(null)
  const conversation = useConversation(conversationId)
  const ask = useAsk(repo.id)
  const usage = useUsage()
  const health = useHealth()
  const elapsed = useElapsed(ask.isPending)

  const name = path.split('/').pop()
  const messages = conversation.data?.messages ?? []
  const assistantOff = health.data?.assistant === false
  const blocked = ask.isPending || assistantOff || usage.data?.questions_left === 0

  // Sawaal bhejta hai. Pehle sawaal mein file ka poora path jod deta hai, taaki assistant ko pata ho
  // kis file ki baat ho rahi hai. Fail ho toh likha hua sawaal wapas box mein aa jaata hai.
  function send(question: string) {
    const text = question.trim()
    if (!text || blocked) return
    const withFile = conversationId === null && !text.includes(path) ? `In ${path}: ${text}` : text
    setPending(withFile)
    setDraft('')
    ask.mutate(
      { conversationId, question: withFile },
      {
        onSuccess: (exchange) => setConversationId(exchange.conversation.id),
        onError: () => setDraft(text),
        onSettled: () => setPending(null),
      },
    )
  }

  if (source) {
    return (
      <div className="flex h-full min-h-[24rem] flex-col">
        <button
          type="button"
          onClick={() => setSource(null)}
          className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2.5 text-[13px] text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Back to the answer
        </button>
        <div className="min-h-0 flex-1">
          <SourcePanel repo={repo} citation={source} />
        </div>
      </div>
    )
  }

  const starters = [
    `What does ${path} do, and how is it organized?`,
    `Who uses ${path}, and for what?`,
    `What could break if I change ${path}, and what should I retest?`,
  ]

  return (
    <div className="flex h-full min-h-[24rem] flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        {messages.length === 0 && !pending && (
          <>
            <h2 className="text-[15px]">Ask about {name}</h2>
            <p className="mt-1.5 text-[13px] text-ink-muted">
              Answers come from the indexed code, with references to the lines behind them.
            </p>
            {assistantOff ? (
              <Notice tone="warning" className="mt-4">
                The assistant is off because the server has no AI model key.
              </Notice>
            ) : (
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {starters.map((question) => (
                  <li key={question}>
                    <button
                      type="button"
                      onClick={() => send(question)}
                      disabled={blocked}
                      className="group flex w-full items-start gap-3 py-3 text-left text-[13px] text-ink-muted transition-colors enabled:hover:text-ink disabled:opacity-50"
                    >
                      <span className="flex-1">{question.replace(path, name ?? path)}</span>
                      <ArrowUpRight
                        className="mt-0.5 size-3.5 shrink-0 text-ink-faint group-hover:text-accent"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <div className="space-y-6">
          {messages.map((message) =>
            message.role === 'user' ? (
              <h2 key={message.id} className="text-[14px] leading-snug break-words">
                {message.content}
              </h2>
            ) : (
              <div key={message.id} className="-mt-3 text-[14px]">
                <Markdown citations={message.citations} onCite={setSource}>
                  {message.content}
                </Markdown>
                <p className="mt-3 text-[12px]">
                  <EvidenceLabel evidence={message.evidence} />
                </p>
              </div>
            ),
          )}
          {pending && (
            <div>
              <h2 className="text-[14px] leading-snug break-words">{pending}</h2>
              <p className="mt-3 flex items-center gap-2 text-[13px] text-ink-muted" role="status">
                <Spinner />
                Reading the code
                <span className="text-ink-faint tabular-nums">{elapsed} s</span>
              </p>
            </div>
          )}
        </div>
        {ask.isError && <ErrorNotice error={ask.error} className="mt-5" />}
        {conversationId !== null && (
          <Link
            to={`${repoPath(repo.id, 'ask')}?c=${conversationId}`}
            className="mt-5 inline-flex items-center gap-1.5 text-[13px] text-ink-muted underline underline-offset-2 hover:text-ink"
          >
            Continue in Ask
          </Link>
        )}
      </div>

      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          send(draft)
        }}
        className="shrink-0 border-t border-line p-3"
      >
        <div className="flex items-center gap-2 rounded-lg border border-line-strong bg-panel py-1 pr-1 pl-3 focus-within:border-ink-faint">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={1500}
            disabled={assistantOff}
            placeholder={`Ask about ${name}`}
            aria-label={`Ask about ${name}`}
            className="min-w-0 flex-1 bg-transparent text-[13px] placeholder:text-ink-faint focus-visible:outline-none"
          />
          <Button type="submit" variant="primary" disabled={blocked || !draft.trim()} className="h-7 w-7 !px-0">
            <ArrowUp className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Ask</span>
          </Button>
        </div>
        {usage.data && (
          <p className="mt-1.5 px-1 text-[12px] text-ink-faint">
            {usage.data.questions_left} of {usage.data.questions_per_day} questions left today
          </p>
        )}
      </form>
    </div>
  )
}
