/**
 * Every page of the app and the URL it lives at.
 * Pages under <RequireAuth> need a signed-in user; the rest are public,
 * including every wiki at /owner/name.
 */
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  ScrollRestoration,
  useLocation,
} from 'react-router'

import { AppShell } from './components/AppShell'
import { ErrorNotice, PageLoader } from './components/ui'
import { ApiError } from './lib/api'
import { useAuth } from './lib/auth'
import { AddRepository } from './pages/AddRepository'
import { AuthPage } from './pages/AuthPage'
import { Dashboard } from './pages/Dashboard'
import { Landing } from './pages/Landing'
import { NotFound } from './pages/NotFound'
import { OAuthReturn } from './pages/OAuthReturn'
import { PublicWiki } from './pages/PublicWiki'
import { Architecture } from './pages/repo/Architecture'
import { Assistant } from './pages/repo/Assistant'
import { Files } from './pages/repo/Files'
import { FirstIssues } from './pages/repo/FirstIssues'
import { History } from './pages/repo/History'
import { DependencyMap } from './pages/repo/Map'
import { Notes } from './pages/repo/Notes'
import { Overview } from './pages/repo/Overview'
import { PullRequests } from './pages/repo/PullRequests'
import { RepoLayout } from './pages/repo/RepoLayout'
import { Search } from './pages/repo/Search'
import { TimeTravel } from './pages/repo/TimeTravel'
import { Wiki } from './pages/repo/Wiki'

// Har page ke bahar ka wrapper: page badalne pe scroll position sambhalta hai (ScrollRestoration)
// aur andar wala page Outlet mein dikhata hai.
function Root() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  )
}

// Protected pages ka darwaza: account load ho raha ho toh loader, API down ho toh error, sign in na
// ho toh /sign-in pe bhejta hai (wapas aane ke `next` link ke saath), warna AppShell ke andar page
// dikhata hai.
function RequireAuth() {
  const { user, loading, error, retry } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <PageLoader label="Loading your account" />
      </div>
    )
  }
  if (!user && error && !(error instanceof ApiError && error.status === 401)) {
    return (
      <div className="mx-auto max-w-md px-6 py-24">
        <ErrorNotice error={error} onRetry={retry} />
      </div>
    )
  }
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/sign-in?next=${next}`} replace />
  }
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  )
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/sign-in', element: <AuthPage mode="sign-in" /> },
      { path: '/sign-in/github', element: <OAuthReturn provider="github" /> },
      { path: '/sign-in/google', element: <OAuthReturn provider="google" /> },
      { path: '/sign-up', element: <AuthPage mode="sign-up" /> },
      {
        element: <RequireAuth />,
        children: [
          { path: '/repos', element: <Dashboard /> },
          { path: '/repos/new', element: <AddRepository /> },
          {
            path: '/repos/:repoId',
            element: <RepoLayout />,
            children: [
              { index: true, element: <Overview /> },
              { path: 'wiki/:slug?', element: <Wiki /> },
              { path: 'files', element: <Files /> },
              { path: 'map', element: <DependencyMap /> },
              { path: 'time-travel', element: <TimeTravel /> },
              { path: 'pulls', element: <PullRequests /> },
              { path: 'first-issues', element: <FirstIssues /> },
              { path: 'search', element: <Search /> },
              { path: 'ask', element: <Assistant /> },
              { path: 'architecture', element: <Architecture /> },
              { path: 'notes', element: <Notes /> },
              { path: 'history', element: <History /> },
            ],
          },
        ],
      },
      // Public wikis, at GitHub's own path: /expressjs/express. Static routes above win.
      { path: '/:owner/:repo/:slug?', element: <PublicWiki /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

// Poore app ka router deta hai. Kaunsa URL kaunsa page dikhata hai, yeh upar `router` mein likha
// hai, aur public wiki /owner/name pe sabse aakhir mein match hoti hai.
export default function App() {
  return <RouterProvider router={router} />
}
