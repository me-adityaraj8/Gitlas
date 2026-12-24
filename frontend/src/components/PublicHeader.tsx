/** The top bar of the pages anyone can open: shared wikis and pricing. */
import { Link } from 'react-router'

import { useAuth } from '../lib/auth'
import { Wordmark } from './Logo'
import { ThemeToggle } from './ThemeToggle'
import { ButtonLink } from './ui'

// Public pages ki upar ki bar: logo, aur signed in ho toh "Your repositories", warna "Sign in".
// Email yahan nahi dikhta.
export function PublicHeader() {
  const { user, loading } = useAuth()
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-4 border-b border-line bg-canvas/85 px-4 backdrop-blur">
      <Link to="/" className="shrink-0 rounded-md" aria-label="Gitlas home">
        <Wordmark />
      </Link>
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        {!loading &&
          (user ? (
            <ButtonLink to="/repos" variant="ghost">
              Your repositories
            </ButtonLink>
          ) : (
            <ButtonLink to="/sign-in" variant="ghost">
              Sign in
            </ButtonLink>
          ))}
      </div>
    </header>
  )
}
