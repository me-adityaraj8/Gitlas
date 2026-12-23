import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'

import { useAuth } from '../../lib/auth'

// Page pe repo ka link lene wale dono forms ka saanjha hissa. Link ko "Add repository" page tak le
// jaata hai; signed out ho toh beech mein sign up aata hai aur uske baad link wahin bhara milta hai.
export function useStart() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [value, setValue] = useState('')

  // Khaali box pe bhi chalta hai: tab bas form wala page khulta hai.
  function submit(event: FormEvent) {
    event.preventDefault()
    const link = value.trim()
    const target = link ? `/repos/new?url=${encodeURIComponent(link)}` : '/repos/new'
    navigate(user ? target : `/sign-up?next=${encodeURIComponent(target)}`)
  }

  return { value, setValue, submit }
}
