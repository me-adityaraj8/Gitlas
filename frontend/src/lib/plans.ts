/**
 * The plans as the app shows them. The server enforces its own copy of these numbers in
 * backend/app/plans.py, so change both.
 */
import type { Usage } from './types'

export const FREE = {
  questionsPerDay: 10,
  wikisPerMonth: 5,
  repositories: 5,
  filesPerRepository: 5_000,
  mbPerRepository: 30,
  mbStored: 100,
}

export const PRO = {
  rupeesPerMonth: 499,
  creditsPerMonth: 1_000,
  repositories: 25,
  filesPerRepository: 15_000,
  mbPerRepository: 100,
  mbStored: 500,
}

// What AI work costs on Pro, and the models planned for it.
export const CREDIT_COSTS = {
  fast: { credits: 1, models: 'Claude Haiku 5.5, GPT-6 Luna or Gemini 3.5 Flash-Lite' },
  strong: { credits: 10, models: 'Claude Sonnet 5.6, GPT-6.2 Sol or Gemini 3.8 Flash' },
  wiki: { credits: 10, models: 'Written by a fast model' },
}

// Number ko hazaar ke comma ke saath likhta hai (15,000). formatNumber bade number chhote kar deta
// hai (15K), par limits poori dikhni chahiye.
export function fullNumber(value: number): string {
  return value.toLocaleString('en')
}

// Bytes ko MB mein deta hai, jaise plan ki limits likhi hain (1 MB = 10 lakh bytes). Thoda sa bhi
// code ho toh kam se kam 1, taaki "0 MB" galat na lage.
export function toMegabytes(bytes: number): number {
  return bytes === 0 ? 0 : Math.max(1, Math.round(bytes / 1_000_000))
}

// "8 of 10 questions left today" wali line. Pro mein roz ki limit nahi hoti, isliye wahan credits
// likhta hai. Dashboard ke alawa Ask aur Explain bhi yahi dikhate hain.
export function questionsLeftText(usage: Usage): string {
  if (usage.credits_per_month !== null) {
    const left = Math.max(0, usage.credits_per_month - usage.credits_used)
    return `${fullNumber(left)} of ${fullNumber(usage.credits_per_month)} credits left this month`
  }
  return `${usage.questions_left} of ${usage.questions_per_day} questions left today`
}

// Limit kab wapas milegi, user ke apne time mein. Server UTC ke hisaab se ginta hai, isliye India
// mein din 5:30 baje badalta hai; "midnight UTC" padh ke kisi ko hisaab na lagana pade.
export function resetTime(period: 'day' | 'month', now = new Date()): string {
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth()
  if (period === 'month') {
    return new Date(Date.UTC(year, month + 1, 1)).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
    })
  }
  return new Date(Date.UTC(year, month, now.getUTCDate() + 1)).toLocaleTimeString('en', {
    hour: 'numeric',
    minute: '2-digit',
  })
}
