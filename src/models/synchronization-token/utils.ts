import { createHash, randomBytes } from 'node:crypto'

// The prefix tells the token apart in the agent's `.env` and in a leak report
const TOKEN_PREFIX = 'ep_'

export const generateToken = (): string =>
  `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`

// The token is random and long, so a plain hash is enough: there is nothing to guess
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex')

export const LAST_CONTACT_INTERVAL_SECONDS = 60
