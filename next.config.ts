import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The E2E server gets its own output folder, since `next dev` locks its folder and a `pnpm dev`
  // may already be running
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  reactCompiler: true,
  serverExternalPackages: ['xlsx'],
  experimental: {
    serverActions: {
      // Secullum reports can exceed the default limit of 1 MB, and Vercel refuses a body over
      // 4.5 MB before the action runs
      bodySizeLimit: '4.5mb'
    }
  }
}

export default nextConfig
