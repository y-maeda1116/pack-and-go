import { describe, expect, it } from 'vitest';
import { buildServiceWorkerSource } from '../vite-plugin-sw';

describe('buildServiceWorkerSource', () => {
  it('ルートと渡したファイルを相対パスで事前キャッシュする', () => {
    const src = buildServiceWorkerSource(['assets/index-abc.js', 'assets/index-abc.css']);
    expect(src).toContain('"./"');
    expect(src).toContain('"assets/index-abc.js"');
    expect(src).toContain('"assets/index-abc.css"');
    expect(src).not.toMatch(/"\/assets/);
  });

  it('ファイル構成が変わるとキャッシュ名が変わる', () => {
    const a = buildServiceWorkerSource(['a.js']);
    const b = buildServiceWorkerSource(['b.js']);
    expect(a.match(/pack-and-go-\w+/)?.[0]).not.toBe(b.match(/pack-and-go-\w+/)?.[0]);
  });

  it('ファイルの並び順に依存しない', () => {
    expect(buildServiceWorkerSource(['a.js', 'b.js'])).toBe(buildServiceWorkerSource(['b.js', 'a.js']));
  });

  it('生成物が構文として正しい', () => {
    expect(() => new Function(buildServiceWorkerSource(['a.js']))).not.toThrow();
  });
});
