import './index.css';
import { mountApp } from './ui/app';

const root = document.getElementById('app');
if (!root) {
  throw new Error('マウント先 #app が見つかりません');
}
mountApp(root);

// 出先の圏外でも使えるよう、本番ビルドでのみ Service Worker を登録する。
// base: './' のため sw.js は相対パスで指定する。
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker の登録に失敗しました', err);
    });
  });
}
