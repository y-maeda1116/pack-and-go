import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';
import { serviceWorkerPlugin } from './vite-plugin-sw';

// base: './' で相対パス化し、ユーザー Pages (user.github.io) と
// リポジトリ Pages (user.github.io/pack-and-go) のどちらでも動作する。
export default defineConfig({
  base: './',
  plugins: [tailwindcss(), serviceWorkerPlugin()],
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
