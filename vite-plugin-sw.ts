import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** キャッシュ対象ファイル。content は世代ハッシュの計算に使う */
export interface PrecacheFile {
  path: string;
  content: string | Uint8Array;
}

/** キャッシュ名の接頭辞。同一オリジンの他アプリのキャッシュと区別するために使う */
const CACHE_PREFIX = 'pack-and-go-';

/** 簡易ハッシュ（FNV-1a）。キャッシュ名の世代管理にのみ使う */
function fnv1a(parts: readonly (string | Uint8Array)[]): string {
  let h = 0x811c9dc5;
  const feed = (byte: number) => {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  for (const part of parts) {
    const bytes = typeof part === 'string' ? new TextEncoder().encode(part) : part;
    for (const b of bytes) feed(b);
    feed(0); // 区切り
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * ビルド成果物を事前キャッシュする Service Worker のソースを生成する。
 * base: './' の相対パスで動くよう、キャッシュ対象は sw.js からの相対 URL にする。
 */
export function buildServiceWorkerSource(files: readonly PrecacheFile[]): string {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  // ファイル名だけでなく内容も含めてハッシュし、同名ファイルの中身だけが変わった場合も更新させる
  const version = fnv1a(sorted.flatMap((f) => [f.path, f.content]));
  const urls = ['./', ...sorted.map((f) => f.path)];
  return `const CACHE_PREFIX = '${CACHE_PREFIX}';
const CACHE = CACHE_PREFIX + '${version}';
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
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(request, { ignoreSearch: true }))
      .then((hit) => {
        if (hit) return hit;
        return fetch(request).catch(() =>
          request.mode === 'navigate'
            ? caches
                .open(CACHE)
                .then((cache) => cache.match('./'))
                .then((page) => page ?? Response.error())
            : Response.error(),
        );
      }),
  );
});
`;
}

const PUBLIC_FILES = [
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
];

export function serviceWorkerPlugin(): Plugin {
  let publicDir = 'public';
  return {
    name: 'pack-and-go-service-worker',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir || join(config.root, 'public');
    },
    generateBundle(_options, bundle) {
      // public/ の静的ファイルは bundle に含まれないため、ディスクから読んで内容もハッシュに含める
      const files: PrecacheFile[] = [
        ...Object.values(bundle).map((item) => ({
          path: item.fileName,
          content: item.type === 'chunk' ? item.code : item.source,
        })),
        ...PUBLIC_FILES.map((name) => ({ path: name, content: readFileSync(join(publicDir, name)) })),
      ];
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: buildServiceWorkerSource(files),
      });
    },
  };
}
