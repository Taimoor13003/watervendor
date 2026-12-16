import type { NextApiRequest, NextApiResponse } from 'next/types'
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

const getBearerToken = (request: NextApiRequest) => {
  const authorization = request.headers.authorization
  if (!authorization?.startsWith('Bearer ')) return null

  return authorization.slice('Bearer '.length).trim() || null
}

const verifyWithIdentityToolkit = async (token: string) => {
  const apiKey = process.env.FIREBASE_WEB_API_KEY

  if (!apiKey) return null

  try {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token })
    })

    return response.ok
  } catch {
    return false
  }
}

const getAdminAuth = () => {
  if (!getApps().length) {
    const projectId = process.env.FIREBASE_PROJECT_ID || 'water-vendor-ce707'
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n')

    // Checking an ID token needs only the project id: the signature is compared
    // with Google's public keys, which are downloaded once and reused for hours.
    initializeApp(
      clientEmail && privateKey ? { projectId, credential: cert({ projectId, clientEmail, privateKey }) } : { projectId }
    )
  }

  return getAuth()
}

const isValidToken = async (token: string) => {
  try {
    await getAdminAuth().verifyIdToken(token)

    return true
  } catch {
    // Not settled here (an expired token, or the public keys could not be
    // downloaded): ask Google itself, as every request did before 16 Dec 2026.
    // That call is why each request used to wait before reaching the database.
    return Boolean(await verifyWithIdentityToolkit(token))
  }
}

export const requireApiAuth = async (request: NextApiRequest, response: NextApiResponse) => {
  // Local development remains usable without production secrets. Production
  // always checks the token.
  if (process.env.NODE_ENV !== 'production' && process.env.REQUIRE_API_AUTH !== 'true') return true

  const token = getBearerToken(request)
  if (!token) {
    response.status(401).json({ error: 'Authentication is required' })

    return false
  }

  if (!(await isValidToken(token))) {
    response.status(401).json({ error: 'Invalid or expired authentication token' })

    return false
  }

  return true
}

// Kept as an alias while existing invoice routes migrate to the generic name.
export const requireInvoiceAuth = requireApiAuth
