import { defineConfig } from '@playwright/test';

const PORT = 4176;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  // Service Worker を確かめるため、ビルドしたものを静的サーバーで配信する。
  // vite preview は Vary: Origin を付けるので、Service Worker のキャッシュが当たらず
  // オフラインの確認ができない（GitHub Pages は Vary: Accept-Encoding だけ）
  webServer: {
    command: `npm run build && npx http-server dist -p ${PORT} -c-1 --silent`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
