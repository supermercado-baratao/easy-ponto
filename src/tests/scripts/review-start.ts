import { execSync, spawn } from 'node:child_process'

import {
  readReviewEnvironment,
  REVIEW_PORT
} from '@/tests/_utils/review-environment'

const { environment } = readReviewEnvironment()
const environment_ = {
  ...process.env,
  ...environment,
  // Apart from review:dev, whose folder `next dev` rewrites
  NEXT_DIST_DIR: '.next/review-build'
}

execSync('pnpm exec next build', { stdio: 'inherit', env: environment_ })

const child = spawn(
  'pnpm',
  ['exec', 'next', 'start', '--port', String(REVIEW_PORT)],
  { stdio: 'inherit', env: environment_ }
)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => child.kill(signal))
}
child.on('exit', (code: number | null) => {
  if (code !== null) process.exitCode = code
})
