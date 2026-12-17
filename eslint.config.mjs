// security-base の共通設定（configs/eslint.config.base.mjs）に、このリポジトリの設定を足したもの。
import securityBase from './configs/eslint.config.base.mjs';

export default [
  ...securityBase,
  {
    ignores: ['dist-ssr/', 'test-results/', 'playwright-report/', '.serena/'],
  },
  {
    // TypeScript 7 は typescript-eslint の対応範囲外（peer typescript <6.1.0）のため、
    // .ts / .tsx は ESLint の対象外にする。型の検査は tsc（npm run typecheck）、
    // 依存の脆弱性は npm audit、秘密情報は secret-scan が受け持つ。
    // ESLint は .js / .mjs の設定ファイルなどに security ルールを適用する。
    ignores: ['**/*.ts', '**/*.tsx'],
  },
];
