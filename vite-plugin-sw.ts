import type { Plugin } from 'vite';

/** 文字列の簡易ハッシュ（FNV-1a）。キャッシュ名の世代管理にのみ使う */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * ビルド成果物を事前キャッシュする Service Worker のソースを生成する。
 * base: './' の相対パスで動くよう、キャッシュ対象は sw.js からの相対 URL にする。
 */
export function buildServiceWorkerSource(files: readonly string[]): string {
  const sorted = [...files].sort();
  const version = fnv1a(sorted.join('\n'));
  const urls = ['./', ...sorted];
  return `const CACHE = 'pack-and-go-${version}';
const PRECACHE = ${JSON.stringify(urls)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(request).catch(() =>
        request.mode === 'navigate' ? caches.match('./') : Response.error(),
      );
    }),
  );
});
`;
}

export function serviceWorkerPlugin(): Plugin {
  return {
    name: 'pack-and-go-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      // public/ の静的ファイルは bundle に含まれないため、ビルド生成物 + 固定の静的ファイルを列挙する
      const files = [
        ...Object.keys(bundle),
        'manifest.webmanifest',
        'icon-192.png',
        'icon-512.png',
        'icon-maskable-512.png',
        'apple-touch-icon.png',
      ];
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: buildServiceWorkerSource(files),
      });
    },
  };
}
