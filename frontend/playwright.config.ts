import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end smoke tests against a running app (the Docker image, or `make dev`).
 * BASE_URL=http://localhost:8001 npx playwright test --trace off
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: 'list',
  use: { baseURL: process.env.BASE_URL ?? 'http://localhost:8000', ...devices['Desktop Chrome'] },
})
