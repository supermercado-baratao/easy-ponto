import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

import { isLocalDatabase } from '@/infra/database/guards'

const REVIEW_DATABASE = 'easy_ponto_review'
const REVIEW_PORT = 3003

// The interface review runs on a database of its own, next to the development one, which it never touches
const readReviewEnvironment = (): {
  developmentUrl: string
  environment: Record<string, string>
} => {
  const development = parseEnv(readFileSync('.env.development', 'utf8'))
  const developmentUrl = development.DATABASE_URL!
  if (!isLocalDatabase(developmentUrl)) {
    throw new Error('Refusing to review over a database that is not local')
  }
  const url = new URL(developmentUrl)
  url.pathname = `/${REVIEW_DATABASE}`

  return {
    developmentUrl,
    environment: {
      DATABASE_URL: url.href,
      BETTER_AUTH_SECRET: development.BETTER_AUTH_SECRET!,
      BETTER_AUTH_URL: `http://localhost:${REVIEW_PORT}`,
      SETUP_TOKEN: development.SETUP_TOKEN!,
      // Empty, so none comes from the .env.local that `next dev` loads
      ABLY_API_KEY: '',
      DEVICE_IP: '',
      DEVICE_LOGIN: '',
      DEVICE_PASSWORD: '',
      DEVICE_SESSION_TOKEN: '',
      NEXT_DIST_DIR: '.next/review'
    }
  }
}

export { readReviewEnvironment, REVIEW_DATABASE, REVIEW_PORT }
