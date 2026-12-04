import { describe, expect, it } from 'vitest';
import { buildServiceWorkerSource, type PrecacheFile } from '../vite-plugin-sw';

describe('buildServiceWorkerSource', () => {
  const f = (path: string, content: string | Uint8Array = ''): PrecacheFile => ({ path, content });
  const cacheName = (src: string) => src.match(/CACHE_PREFIX \+ '(\w+)'/)?.[1];

  it('ルートと渡したファイルを相対パスで事前キャッシュする', () => {
    const src = buildServiceWorkerSource([f('assets/index-abc.js'), f('assets/index-abc.css')]);
    expect(src).toContain('"./"');
    expect(src).toContain('"assets/index-abc.js"');
    expect(src).toContain('"assets/index-abc.css"');
    expect(src).not.toMatch(/"\/assets/);
  });

  it('ファイル構成が変わるとキャッシュ名が変わる', () => {
    const a = buildServiceWorkerSource([f('a.js')]);
    const b = buildServiceWorkerSource([f('b.js')]);
    expect(cacheName(a)).not.toBe(cacheName(b));
  });

  it('ファイル名が同じでも内容が変わるとキャッシュ名が変わる', () => {
    const a = buildServiceWorkerSource([f('index.html', '<p>old</p>')]);
    const b = buildServiceWorkerSource([f('index.html', '<p>new</p>')]);
    expect(cacheName(a)).toBeTruthy();
    expect(cacheName(a)).not.toBe(cacheName(b));
  });

  it('バイナリの内容変更も検知する', () => {
    const a = buildServiceWorkerSource([f('icon.png', new Uint8Array([1, 2, 3]))]);
    const b = buildServiceWorkerSource([f('icon.png', new Uint8Array([1, 2, 4]))]);
    expect(cacheName(a)).not.toBe(cacheName(b));
  });

  it('自アプリ接頭辞のキャッシュだけを削除し、他アプリのキャッシュは残す', () => {
    const src = buildServiceWorkerSource([f('a.js')]);
    expect(src).toContain("k.startsWith(CACHE_PREFIX)");
  });

  it('オフライン遷移で ./ が無くても Response を返す', () => {
    const src = buildServiceWorkerSource([f('a.js')]);
    expect(src).toContain('page ?? Response.error()');
  });

  it('ファイルの並び順に依存しない', () => {
    expect(buildServiceWorkerSource([f('a.js'), f('b.js')])).toBe(
      buildServiceWorkerSource([f('b.js'), f('a.js')]),
    );
  });

  it('生成物が構文として正しい', () => {
    expect(() => new Function(buildServiceWorkerSource([f('a.js')]))).not.toThrow();
  });
});
