import { spawn } from 'node:child_process'

import {
  readReviewEnvironment,
  REVIEW_PORT
} from '@/tests/_utils/review-environment'

const { environment } = readReviewEnvironment()

const child = spawn(
  'pnpm',
  ['exec', 'next', 'dev', '--port', String(REVIEW_PORT)],
  { stdio: 'inherit', env: { ...process.env, ...environment } }
)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => child.kill(signal))
}
child.on('exit', (code: number | null) => {
  if (code !== null) process.exitCode = code
})
