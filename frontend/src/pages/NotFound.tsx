import { ContourArt } from '../components/ContourArt'
import { Wordmark } from '../components/Logo'
import { ButtonLink } from '../components/ui'

// Galat URL pe dikhne wala 404 page, home page ke link ke saath.
export function NotFound() {
  return (
    <div className="relative grid min-h-dvh place-items-center px-6">
      <ContourArt />
      <div className="relative w-full max-w-md rounded-2xl border border-line bg-canvas p-6 shadow-[0_24px_60px_-30px_rgb(7_23_27/0.35)] sm:p-10">
        <Wordmark />
        <h1 className="mt-8 text-2xl">This page doesn&apos;t exist</h1>
        <p className="mt-2 text-ink-muted">The link may be mistyped, or the page has moved.</p>
        <ButtonLink to="/" className="mt-6">
          Go to the home page
        </ButtonLink>
      </div>
    </div>
  )
}
