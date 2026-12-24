/**
 * Ask questions about a repository. The conversation sits on the left; the code
 * a reference points to opens on the right, so every claim can be checked.
 */
import { ArrowUp, SquarePen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router'

import { EvidenceLabel, UsageMeta } from '../../components/AnswerMeta'
import { Markdown } from '../../components/Markdown'
import { NotReady } from '../../components/NotReady'
import { SourcePanel } from '../../components/SourcePanel'
import { Button, ErrorNotice, Notice, PageLoader, PathLabel, Spinner } from '../../components/ui'
import { citationNumber, citedFiles } from '../../lib/citations'
import { lineRange } from '../../lib/format'
import { questionsLeftText, resetTime } from '../../lib/plans'
import { useAsk, useConversation, useHealth, useSuggestions, useUsage } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import type { Citation, Message, RepositoryDetail } from '../../lib/types'
import { useElapsed } from '../../lib/useElapsed'

/** A selected reference remembers which answer it came from. */
type Selection = { messageId: number; citation: Citation }

// Ek jawab dikhata hai: Markdown with citations, cite ki gayi files ke buttons, evidence label aur
// model/tokens/time. Citation pe click karne se right side mein woh code khulta hai.
function Answer({
  message,
  selected,
  onSelect,
}: {
  message: Message
  selected: Selection | null
  onSelect: (selection: Selection) => void
}) {
  // Citation chunne pe yaad rakhta hai ki woh kis jawab ki hai (messageId ke saath), taaki sahi
  // jawab ka chip active dikhe.
  const select = (citation: Citation) => onSelect({ messageId: message.id, citation })
  const active = selected?.messageId === message.id ? selected.citation.id : null
  const files = citedFiles(message.citations)

  return (
    <div className="mt-4">
      <Markdown citations={message.citations} onCite={select} activeCitation={active}>
        {message.content}
      </Markdown>
      {files.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-ink-faint">Cited files</span>
          {files.map(({ path, citation }) => (
            <button
              key={path}
              type="button"
              onClick={() => select(citation)}
              className="rounded border border-line px-2 py-0.5 font-mono text-[12px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              {path}
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
        <EvidenceLabel evidence={message.evidence} />
        <UsageMeta
          model={message.model}
          inputTokens={message.input_tokens}
          outputTokens={message.output_tokens}
          latencyMs={message.latency_ms}
        />
      </div>
    </div>
  )
}

// Jab koi citation chuni na ho, right side pe dikhta hai: aakhri jawab likhne ke liye kaunse code
// pieces padhe gaye (best match pehle). Kuch na ho toh chhota sa explanation.
/** Before a reference is picked: the code that was read to write the latest answer. */
function SourcesRead({ answer, onSelect }: { answer?: Message; onSelect: (selection: Selection) => void }) {
  const sources = answer?.retrieval?.sources ?? []
  if (!answer || sources.length === 0) {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <p className="max-w-xs text-sm text-ink-faint">
          References in answers open here, next to the conversation, with the cited lines
          highlighted.
        </p>
      </div>
    )
  }
  return (
    <div className="h-full overflow-y-auto p-5">
      <h2 className="text-[15px]">Code read for the latest answer</h2>
      <p className="mt-1 text-[13px] text-ink-faint">
        {sources.length} pieces found by {answer.retrieval?.mode} search, best match first.
      </p>
      <ul className="mt-4 space-y-0.5">
        {sources.map((source) => (
          <li key={source.id}>
            <button
              type="button"
              onClick={() => onSelect({ messageId: answer.id, citation: source })}
              className="flex w-full items-start gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-panel"
            >
              <span className="cite-chip mt-0.5 shrink-0">{citationNumber(source.id)}</span>
              <span className="min-w-0">
                <PathLabel path={source.path} className="text-[13px]" />
                <span className="block text-[12px] text-ink-faint">
                  {lineRange(source.start_line, source.end_line)}
                  {source.symbol ? ` in ${source.symbol}` : ''}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Neeche ka sawaal likhne ka box aur "Ask" button. Box text ke saath badhta hai aur 2000 characters
// tak leta hai.
function Composer({
  value,
  onChange,
  onSubmit,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  disabled: boolean
}) {
  // Enter dabane pe sawaal bhejta hai, Shift+Enter pe nayi line. IME se typing (jaise
  // Hindi/Japanese keyboard) chal rahi ho toh Enter ko submit nahi maanta.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter asks; Shift+Enter adds a line. Ignore Enter while an IME is composing.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      onSubmit()
    }
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
      className="sticky bottom-0 border-t border-line bg-canvas px-5 pt-3 pb-2"
    >
      <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-lg border border-line-strong bg-panel px-3 py-2 focus-within:border-ink-faint">
        <textarea
          rows={1}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          maxLength={2000}
          placeholder="Ask how something works, where it happens, or why"
          aria-label="Your question"
          className="field-sizing-content max-h-40 min-h-7 flex-1 resize-none bg-transparent py-1 text-[15px] text-ink placeholder:text-ink-faint focus-visible:outline-none"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={disabled || !value.trim()}
          className="h-8 px-2.5"
          title="Ask"
        >
          <ArrowUp className="size-4" aria-hidden="true" />
          <span className="sr-only">Ask</span>
        </Button>
      </div>
      <p className="mx-auto mt-1.5 max-w-3xl text-[12px] text-ink-faint">
        Enter to ask, Shift+Enter for a new line.
      </p>
    </form>
  )
}

// Assistant ki poori screen: left mein conversation (suggestions, sawaal-jawab, loading timer),
// right mein cite kiya code. Conversation id URL mein ?c= se rehti hai, isliye refresh ya link
// share karne pe wahi baat khulti hai.
function AssistantReady({ repo }: { repo: RepositoryDetail }) {
  const [params, setParams] = useSearchParams()
  const conversationId = Number(params.get('c')) || null
  const conversation = useConversation(conversationId)
  const ask = useAsk(repo.id)
  const usage = useUsage()
  const health = useHealth()
  const suggestions = useSuggestions(repo.id)
  const [draft, setDraft] = useState(params.get('q') ?? '')
  const [pending, setPending] = useState<string | null>(null)
  const [selected, setSelected] = useState<Selection | null>(null)
  const elapsed = useElapsed(ask.isPending)
  const thread = useRef<HTMLDivElement>(null)

  const messages = conversationId ? (conversation.data?.messages ?? []) : []
  const latestAnswer = messages.findLast((message) => message.role === 'assistant')
  // A selection from another conversation is simply not shown.
  const visible = selected && messages.some((m) => m.id === selected.messageId) ? selected : null
  const assistantOff = health.data?.assistant === false
  const outOfQuestions = usage.data?.questions_left === 0

  // Keep the newest exchange in view.
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [messages.length, pending])

  // Sawaal bhejta hai: turant screen pe dikhata hai, jawab aane pe pehli citation khol deta hai aur
  // nayi conversation ho toh URL mein uski id daal deta hai. Fail ho toh sawaal box mein wapas aa
  // jaata hai, taaki dobara type na karna pade.
  function submit(question: string) {
    const text = question.trim()
    if (!text || ask.isPending) return
    setPending(text)
    setDraft('')
    ask.mutate(
      { conversationId, question: text },
      {
        onSuccess: (exchange) => {
          const first = exchange.answer.citations[0]
          setSelected(first ? { messageId: exchange.answer.id, citation: first } : null)
          if (conversationId === null) setParams({ c: String(exchange.conversation.id) })
        },
        onError: () => setDraft(text), // give the question back so it isn't lost
        onSettled: () => setPending(null),
      },
    )
  }

  // Nayi conversation shuru karta hai: purani error, chuni citation aur URL ki id saaf karke.
  function startNew() {
    ask.reset()
    setSelected(null)
    setParams({})
  }

  return (
    <div className="lg:grid lg:h-[calc(100dvh-3rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      <section className="flex min-h-[calc(100dvh-3rem)] flex-col lg:h-full lg:min-h-0">
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-2.5">
          <h1 className="truncate text-[15px]">{conversation.data?.title ?? 'New conversation'}</h1>
          <div className="flex shrink-0 items-center gap-3">
            {usage.data && (
              <span className="text-[13px] text-ink-faint">
                {questionsLeftText(usage.data)}
              </span>
            )}
            {conversationId && (
              <Button variant="ghost" onClick={startNew} className="h-8">
                <SquarePen className="size-4" aria-hidden="true" />
                New
              </Button>
            )}
          </div>
        </header>

        <div ref={thread} className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
          <div className="mx-auto max-w-3xl">
            {conversation.isLoading && <PageLoader label="Loading the conversation" />}
            {conversation.isError && (
              <ErrorNotice error={conversation.error} onRetry={() => void conversation.refetch()} />
            )}

            {messages.length === 0 && !pending && !conversation.isLoading && (
              <div className="py-6">
                <h2 className="text-xl">Ask about {repo.full_name}</h2>
                <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">
                  Answers are written from the indexed code. Numbered references open the lines
                  behind each claim, and the answer says when the code doesn&apos;t settle the
                  question.
                </p>
                {assistantOff ? (
                  <Notice tone="warning" className="mt-6">
                    The assistant is off because the server has no AI model key. Search and the
                    file explorer still work.
                  </Notice>
                ) : (
                  suggestions.data &&
                  suggestions.data.length > 0 && (
                    <ul className="mt-6 space-y-2">
                      {suggestions.data.map((question) => (
                        <li key={question}>
                          <button
                            type="button"
                            onClick={() => submit(question)}
                            disabled={ask.isPending || outOfQuestions}
                            className="w-full rounded-lg border border-line px-4 py-2.5 text-left text-[15px] text-ink-muted transition-colors hover:border-line-strong hover:bg-panel hover:text-ink disabled:opacity-50"
                          >
                            {question}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )
                )}
              </div>
            )}

            {messages.map((message, index) =>
              message.role === 'user' ? (
                <h2
                  key={message.id}
                  className={`text-[17px] leading-snug font-semibold ${
                    index > 0 ? 'mt-10 border-t border-line pt-8' : ''
                  }`}
                >
                  {message.content}
                </h2>
              ) : (
                <Answer key={message.id} message={message} selected={visible} onSelect={setSelected} />
              ),
            )}

            {pending && (
              <div className={messages.length > 0 ? 'mt-10 border-t border-line pt-8' : ''}>
                <h2 className="text-[17px] leading-snug font-semibold">{pending}</h2>
                <p className="mt-4 flex items-center gap-2 text-sm text-ink-muted" role="status">
                  <Spinner />
                  Finding the relevant code and writing an answer
                  <span className="tabular-nums text-ink-faint">{elapsed} s</span>
                </p>
              </div>
            )}

            {ask.isError && <ErrorNotice error={ask.error} className="mt-6" />}
          </div>
        </div>

        {outOfQuestions && (
          <p className="border-t border-line px-5 py-2 text-center text-[13px] text-ink-muted">
            {usage.data?.credits_per_month
              ? `You’ve used this month’s credits. They renew ${resetTime('month')}.`
              : `You’ve used today’s questions. You get more at ${resetTime('day')}.`}{' '}
            <Link to="/pricing" className="underline underline-offset-4 hover:text-ink">
              See plans
            </Link>
          </p>
        )}
        <Composer
          value={draft}
          onChange={setDraft}
          onSubmit={() => submit(draft)}
          disabled={ask.isPending || assistantOff || outOfQuestions}
        />
      </section>

      <aside
        aria-label="Source code"
        className={`${
          visible ? 'fixed inset-x-0 bottom-0 z-40 flex h-[75dvh]' : 'hidden'
        } min-h-0 flex-col border-t border-line-strong bg-canvas lg:static lg:z-auto lg:flex lg:h-auto lg:border-t-0 lg:border-l lg:border-line`}
      >
        {visible ? (
          <SourcePanel repo={repo} citation={visible.citation} onClose={() => setSelected(null)} />
        ) : (
          <SourcesRead answer={latestAnswer} onSelect={setSelected} />
        )}
      </aside>
    </div>
  )
}

// Ask tab ka entry: repo ready ho toh AssistantReady, warna NotReady.
export function Assistant() {
  const repo = useRepo()
  return repo.status === 'ready' ? <AssistantReady repo={repo} /> : <NotReady repo={repo} />
}
