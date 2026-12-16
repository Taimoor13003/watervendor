import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const verifyIdToken = vi.fn()
vi.mock('firebase-admin/app', () => ({ cert: vi.fn(), getApps: () => [], initializeApp: vi.fn() }))
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ verifyIdToken }) }))

import { requireApiAuth } from '../require-invoice-auth'

const google = vi.fn()

const call = async (authorization?: string) => {
  const response: any = { status: vi.fn(() => response), json: vi.fn() }
  const allowed = await requireApiAuth({ headers: { authorization } } as any, response)

  return { allowed, status: response.status.mock.calls[0]?.[0] }
}

describe('requireApiAuth', () => {
  beforeEach(() => {
    vi.stubEnv('REQUIRE_API_AUTH', 'true')
    vi.stubEnv('FIREBASE_WEB_API_KEY', 'key')
    vi.stubGlobal('fetch', google)
    verifyIdToken.mockReset()
    google.mockReset()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('accepts a valid token without calling Google', async () => {
    verifyIdToken.mockResolvedValue({ uid: 'u1' })
    expect(await call('Bearer good')).toEqual({ allowed: true, status: undefined })
    expect(google).not.toHaveBeenCalled()
  })

  it('asks Google when the local check cannot be done', async () => {
    verifyIdToken.mockRejectedValue(new Error('public keys unavailable'))
    google.mockResolvedValue({ ok: true })
    expect((await call('Bearer good')).allowed).toBe(true)
    expect(google).toHaveBeenCalledTimes(1)
  })

  it('refuses a token that both checks refuse', async () => {
    verifyIdToken.mockRejectedValue(new Error('expired'))
    google.mockResolvedValue({ ok: false })
    expect(await call('Bearer bad')).toEqual({ allowed: false, status: 401 })
    google.mockRejectedValue(new Error('network'))
    expect(await call('Bearer bad')).toEqual({ allowed: false, status: 401 })
  })

  it('refuses a request without a token', async () => {
    expect(await call()).toEqual({ allowed: false, status: 401 })
    expect(verifyIdToken).not.toHaveBeenCalled()
  })
})
