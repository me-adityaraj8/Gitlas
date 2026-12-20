import { Wordmark } from '../components/Logo'
import { ButtonLink } from '../components/ui'

// Galat URL pe dikhne wala 404 page, home page ke link ke saath.
export function NotFound() {
  return (
    <div className="page-glow grid min-h-dvh place-items-center px-6">
      <div className="max-w-sm">
        <Wordmark />
        <h1 className="mt-8 text-2xl">This page doesn&apos;t exist</h1>
        <p className="mt-2 text-mist-muted">The link may be mistyped, or the page has moved.</p>
        <ButtonLink to="/" className="mt-6">
          Go to the home page
        </ButtonLink>
      </div>
    </div>
  )
}
