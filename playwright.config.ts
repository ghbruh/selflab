import {defineConfig, devices} from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 60_000,
  use: {baseURL: 'http://127.0.0.1:4317', screenshot: 'only-on-failure', trace: 'retain-on-failure'},
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4317 --strictPort',
    url: 'http://127.0.0.1:4317',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    {name:'desktop', use:{...devices['Desktop Chrome'], viewport:{width:1440,height:960}, launchOptions:{executablePath:process.env.SELFLAB_CHROMIUM}}},
    {name:'android', use:{...devices['Pixel 5'], viewport:{width:360,height:810}, launchOptions:{executablePath:process.env.SELFLAB_CHROMIUM}}},
    {name:'mobile', use:{...devices['iPhone 13'], launchOptions:{executablePath:process.env.SELFLAB_WEBKIT}}},
  ],
})
