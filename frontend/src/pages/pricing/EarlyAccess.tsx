/** Ask for Pro before it is on sale. It takes no money and changes no plan. */
import { Button, ButtonLink, Spinner } from '../../components/ui'
import { errorText } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useEarlyAccess, useUsage } from '../../lib/queries'

// "Get early access" button. Signed out ho toh pehle sign up pe bhejta hai aur wapas isi page pe
// laata hai; signed in ho toh naam list mein daalta hai, aur wahi se hataya bhi ja sakta hai.
export function EarlyAccess() {
  const { user, loading } = useAuth()
  const usage = useUsage(!!user)
  const save = useEarlyAccess()

  if (!user) {
    return (
      <ButtonLink
        to="/sign-up?next=/pricing"
        variant="primary"
        className="w-full"
        aria-disabled={loading}
      >
        Get early access
      </ButtonLink>
    )
  }
  if (usage.data?.early_access) {
    return (
      <p className="text-[14px]">
        You’re on the early-access list.{' '}
        <button
          type="button"
          onClick={() => save.mutate(false)}
          disabled={save.isPending}
          className="text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
        >
          Leave the list
        </button>
      </p>
    )
  }
  return (
    <>
      <Button
        variant="primary"
        className="w-full"
        onClick={() => save.mutate(true)}
        disabled={save.isPending || !usage.data}
      >
        {save.isPending && <Spinner />}
        Get early access
      </Button>
      {save.isError && (
        <p role="alert" className="mt-2 text-[13px] text-failed">
          {errorText(save.error)}
        </p>
      )}
    </>
  )
}
