import { defineConfig } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const baseURL = 'http://127.0.0.1:5173'
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: join(tmpdir(), 'sill-e2e'),
  use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', viewport: { width: 1440, height: 900 } },
  webServer: { command: 'npm run dev -- --port 5173 --strictPort', url: baseURL, reuseExistingServer: true },
})
