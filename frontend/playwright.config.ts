import process from 'node:process'
import { defineConfig, devices } from '@playwright/test'

const ADDRESS = 'http://127.0.0.1:4175'
const CI = !!process.env.CI

export default defineConfig({
  testDir: './e2e',
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: ADDRESS,
    headless: true,
    // A browser already on the computer; without it, the one Playwright installed
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // The built website and the API, over a temporary database (see the script)
    command: 'node test/e2e-server.ts',
    cwd: '../backend',
    url: ADDRESS,
    reuseExistingServer: false,
    // The first run downloads the MongoDB server program, which can take a minute or two
    timeout: 180_000,
    stdout: 'pipe',
    // Asked to stop, so that it can stop its database, rather than being killed
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
})
