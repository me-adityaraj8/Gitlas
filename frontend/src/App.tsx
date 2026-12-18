import { SystemStatus } from './components/SystemStatus'

export default function App() {
  return (
    <main className="lens-glow grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-md rounded-xl border border-hairline bg-slate/80 p-8">
        <h1 className="text-2xl">RepoLens</h1>
        <p className="mt-2 text-mist-muted">
          Index a public GitHub repository, search it, and ask questions answered from its source.
        </p>
        <div className="mt-6 border-t border-hairline pt-4">
          <SystemStatus />
        </div>
      </div>
    </main>
  )
}
