/**
 * The button at the bottom right of every signed-in page, and the panel it opens:
 * how to connect an AI app to Gitlas's MCP server.
 */
import { Cable, Check, Copy, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useLocation } from 'react-router'

import { relativeTime } from '../lib/format'
import { MCP_APPS } from '../lib/mcp'
import { useCreateMcpKey, useMcpKey, useRemoveMcpKey } from '../lib/queries'
import type { McpKeyStatus } from '../lib/types'
import { Button, ErrorNotice, Spinner } from './ui'

const LINK = 'text-ink underline underline-offset-4 hover:text-accent disabled:opacity-55'

// AI app aur Gitlas ke beech ki rassi: key na ho toh khuli padi, key ban gayi toh dheeli, aur app ne
// pehli baar use kiya toh tani hui. Ek nazar mein pata chalta hai ki connection chala ya nahi.
function MooringLine({ status }: { status: McpKeyStatus }) {
  const state = status.used_at ? 'taut' : status.created_at ? 'slack' : 'loose'
  const line = {
    loose: 'M30 16 C44 40 70 44 104 40 M306 16 C292 40 266 44 232 40',
    slack: 'M30 16 C100 48 236 48 306 16',
    taut: 'M30 16 L306 16',
  }[state]
  const text = {
    loose: 'Not connected yet',
    slack: 'Waiting for your app to call',
    taut: `Connected, used ${status.used_at ? relativeTime(status.used_at) : ''}`,
  }[state]

  return (
    <div className="rounded-lg bg-sea px-4 pt-4 pb-3">
      <svg viewBox="0 0 336 50" className="block w-full" aria-hidden="true">
        <path
          d={line}
          fill="none"
          strokeWidth={state === 'taut' ? 2.5 : 2}
          strokeLinecap="round"
          strokeDasharray={state === 'slack' ? '5 5' : undefined}
          className={state === 'taut' ? 'stroke-accent' : 'stroke-ink-faint'}
        />
        {[30, 306].map((x) => (
          <g key={x} className="fill-ink">
            <rect x={x - 5} y={10} width={10} height={34} rx={2} />
            <rect x={x - 10} y={6} width={20} height={7} rx={3.5} />
            <rect x={x - 13} y={43} width={26} height={4} rx={2} />
          </g>
        ))}
      </svg>
      <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[12px] text-ink-muted">
        <span className="whitespace-nowrap">Your AI app</span>
        <span role="status" className="text-center text-[13px] font-medium text-ink">
          {text}
        </span>
        <span>Gitlas</span>
      </div>
    </div>
  )
}

// Chuni hui app ka setup aur Copy button. Key abhi dikh rahi ho toh text mein asli key hoti hai,
// warna YOUR_KEY.
function Setup({ apiKey }: { apiKey: string | null }) {
  const [appId, setAppId] = useState(MCP_APPS[0].id)
  const [copied, setCopied] = useState(false)
  const tabs = useRef<HTMLDivElement>(null)
  const app = MCP_APPS.find((item) => item.id === appId) ?? MCP_APPS[0]
  const text = app.setup(`${window.location.origin}/api/mcp`, apiKey ?? 'YOUR_KEY')

  // Setup ko clipboard pe daalta hai. Browser mana kare toh chup rehta hai, kyunki text saamne hai
  // aur haath se bhi select ho sakta hai.
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // The browser refused clipboard access; the text can still be selected.
    }
  }

  // Tabs ko arrow keys se chalata hai, jaisa keyboard users tabs se ummeed karte hain.
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    const next = (MCP_APPS.indexOf(app) + step + MCP_APPS.length) % MCP_APPS.length
    setAppId(MCP_APPS[next].id)
    tabs.current?.querySelectorAll('button')[next].focus()
  }

  return (
    <div>
      <div
        ref={tabs}
        role="tablist"
        aria-label="Your AI app"
        onKeyDown={onKeyDown}
        className="flex flex-wrap gap-x-4 border-b border-line text-[13px]"
      >
        {MCP_APPS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`mcp-tab-${item.id}`}
            aria-selected={item === app}
            aria-controls="mcp-setup"
            tabIndex={item === app ? 0 : -1}
            onClick={() => setAppId(item.id)}
            className={`-mb-px border-b-2 py-2 ${
              item === app
                ? 'border-accent font-medium text-ink'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div id="mcp-setup" role="tabpanel" aria-labelledby={`mcp-tab-${app.id}`} className="pt-3">
        <p className="text-[13px] text-ink-muted">{app.where}</p>
        <pre className="mt-2 max-h-52 overflow-y-auto rounded-md border border-line bg-canvas p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-ink wrap-anywhere">
          {text}
        </pre>
        <Button className="mt-2 h-8 px-3 text-[13px]" onClick={() => void copy()}>
          {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  )
}

// Key banane, badalne aur hatane ka hissa. Badalna ya hatana judi hui apps ko band kar deta hai,
// isliye pehle ek baar poochta hai.
function KeyControls({
  status,
  apiKey,
  onKey,
}: {
  status: McpKeyStatus
  apiKey: string | null
  onKey: (key: string | null) => void
}) {
  const create = useCreateMcpKey()
  const remove = useRemoveMcpKey()
  const [asking, setAsking] = useState<'replace' | 'remove' | null>(null)
  const busy = create.isPending || remove.isPending

  // Naya key banata hai aur upar bhejta hai, taaki setup ke text mein turant dikhe.
  function makeKey() {
    remove.reset()
    create.mutate(undefined, {
      onSuccess: ({ key }) => {
        onKey(key)
        setAsking(null)
      },
    })
  }

  // Key hata deta hai; judi hui saari apps usi waqt disconnect ho jaati hain.
  function removeKey() {
    create.reset()
    remove.mutate(undefined, {
      onSuccess: () => {
        onKey(null)
        setAsking(null)
      },
    })
  }

  const error = create.error ?? remove.error
  return (
    <div className="space-y-3 text-[13px] text-ink-muted">
      {error && <ErrorNotice error={error} />}
      {!status.created_at ? (
        <>
          <p>Your app needs a key to read your repositories. It goes into the setup below.</p>
          <Button variant="primary" onClick={makeKey} disabled={busy}>
            {busy && <Spinner />}
            Create a key
          </Button>
        </>
      ) : asking ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="basis-full text-ink">
            Apps that use the current key will stop working. Go on?
          </p>
          <button
            type="button"
            className={LINK}
            disabled={busy}
            onClick={asking === 'replace' ? makeKey : removeKey}
          >
            {asking === 'replace' ? 'Replace the key' : 'Remove the key'}
          </button>
          <button type="button" className={LINK} disabled={busy} onClick={() => setAsking(null)}>
            Keep it
          </button>
        </div>
      ) : (
        <>
          <p>
            {apiKey
              ? 'Your key is in the setup below. Copy it now: Gitlas keeps only a hash, so it can’t show the key again.'
              : `You made a key ${relativeTime(status.created_at)}. Gitlas can’t show it again, so replace it if you’ve lost it.`}
          </p>
          <div className="flex gap-4">
            <button type="button" className={LINK} onClick={() => setAsking('replace')}>
              Replace key
            </button>
            <button type="button" className={LINK} onClick={() => setAsking('remove')}>
              Remove key
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// Khula hua panel: connection ki haalat, key, har app ka setup, aur app kya dekh sakti hai. Modal
// nahi hai, taaki peeche ka page chalta rahe.
function ConnectPanel({
  apiKey,
  onKey,
  onClose,
}: {
  apiKey: string | null
  onKey: (key: string | null) => void
  onClose: () => void
}) {
  const status = useMcpKey()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => heading.current?.focus(), [])

  return (
    <section
      id="connect-mcp"
      role="dialog"
      aria-labelledby="connect-mcp-title"
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="fixed inset-x-0 bottom-0 z-40 max-h-[85dvh] overflow-y-auto rounded-t-xl border border-line-strong bg-panel p-5 shadow-[0_12px_40px_rgb(7_23_27/0.22)] sm:right-4 sm:bottom-4 sm:left-auto sm:max-h-[calc(100dvh-5rem)] sm:w-[27rem] sm:rounded-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="connect-mcp-title" ref={heading} tabIndex={-1} className="text-[17px] focus:outline-none">
          Use Gitlas in your AI app
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-m-1.5 rounded-md p-1.5 text-ink-muted hover:bg-raised hover:text-ink"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1.5 mb-4 text-sm text-ink-muted">
        Connect over MCP, then ask about your repositories where you write code. Your app can search
        them, read files and wikis, and check what a change could break.
      </p>
      {status.isPending && (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner /> Checking your connection
        </p>
      )}
      {status.isError && <ErrorNotice error={status.error} onRetry={() => void status.refetch()} />}
      {status.data && (
        <div className="space-y-4">
          <MooringLine status={status.data} />
          <KeyControls status={status.data} apiKey={apiKey} onKey={onKey} />
          <Setup apiKey={apiKey} />
          <p className="border-t border-line pt-3 text-[12.5px] text-ink-muted">
            Your app can only read, and only the repositories in your account. It never sees your
            notes or conversations. Keep the key private, like a password.
          </p>
        </div>
      )}
    </section>
  )
}

// Neeche right ka button aur uska panel. Abhi bani key yahin yaad rehti hai, taaki panel band karke
// kholne pe na kho jaye; page reload hone pe chali jaati hai.
export function ConnectMcp() {
  const [open, setOpen] = useState(false)
  const [apiKey, setApiKey] = useState<string | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()
  // Two pages have something in this corner that must stay free: the question box of Ask, until
  // there is room for its side panel, and the zoom buttons of Pull requests once its map fills the
  // height of the screen.
  const place = pathname.endsWith('/ask')
    ? 'bottom-28 lg:bottom-4'
    : pathname.endsWith('/pulls')
      ? 'bottom-4 lg:bottom-24'
      : 'bottom-4'

  // Panel band karta hai aur focus wapas button pe laata hai, taaki keyboard user apni jagah na
  // khoye.
  function close() {
    setOpen(false)
    requestAnimationFrame(() => button.current?.focus())
  }

  if (open) return <ConnectPanel apiKey={apiKey} onKey={setApiKey} onClose={close} />
  return (
    <button
      ref={button}
      type="button"
      onClick={() => setOpen(true)}
      className={`fixed right-4 z-30 flex h-10 items-center gap-2 rounded-full border border-line-strong bg-panel px-3 text-sm font-medium text-ink shadow-[0_4px_16px_rgb(7_23_27/0.14)] transition-colors hover:border-ink-faint hover:bg-raised sm:px-4 ${place}`}
    >
      <Cable className="size-4 text-accent" aria-hidden="true" />
      <span className="max-sm:sr-only">Connect MCP</span>
    </button>
  )
}
