// Text to show for a failed API request. Our routes answer { error: 'text' } or
// { message: 'text' }, but when Vercel itself fails a request (a timeout, a
// crashed function, a body too large) it answers { error: { code, message } }.
// Putting that object in a toast or on the page crashed the whole screen with
// "Application error: a client-side exception has occurred", so anything that
// is not text falls back to the screen's own message.
export const apiErrorMessage = (error: unknown, fallback: string): string => {
  const data = (error as { response?: { data?: { message?: unknown; error?: unknown } } } | null)?.response?.data

  for (const value of [data?.message, data?.error]) {
    if (typeof value === 'string' && value.trim()) return value
  }

  return fallback
}
