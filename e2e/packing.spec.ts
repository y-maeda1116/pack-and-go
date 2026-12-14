import { test, expect, type Page } from '@playwright/test';

const TODAY = new Date('2026-12-16T10:00:00+09:00');

async function open(page: Page, now: Date = TODAY) {
  await page.clock.setFixedTime(now);
  await page.goto('./');
}

const tab = (page: Page, label: 'メンバー' | '持ち物を作る' | 'リスト') =>
  page.locator('nav button', { hasText: label });

async function addAdult(page: Page, name: string) {
  await tab(page, 'メンバー').click();
  await page.getByPlaceholder('名前（例: パパ・長男）').fill(name);
  await page.getByRole('button', { name: '大人', exact: true }).click();
  await page.getByRole('button', { name: '追加する' }).click();
  await expect(page.locator('main').getByText(name, { exact: true })).toBeVisible();
}

async function addChild(
  page: Page,
  name: string,
  birth: { y: number; m: number; d: number },
  opts: { stroller?: boolean } = {},
) {
  await tab(page, 'メンバー').click();
  await page.getByPlaceholder('名前（例: パパ・長男）').fill(name);
  await page.getByRole('button', { name: '子ども', exact: true }).click();
  const selects = page.locator('main select');
  await selects.nth(0).selectOption(String(birth.y));
  await selects.nth(1).selectOption(String(birth.m));
  await selects.nth(2).selectOption(String(birth.d));
  if (opts.stroller) await page.getByLabel('ベビーカーを使うことがある').check();
  await page.getByRole('button', { name: '追加する' }).click();
  await expect(page.locator('main').getByText(name, { exact: true })).toBeVisible();
}

async function generate(
  page: Page,
  names: string[],
  opts: { destination?: string; flags?: string[] } = {},
) {
  await tab(page, '持ち物を作る').click();
  for (const n of names) await page.locator('main button', { hasText: n }).click();
  if (opts.destination) await page.locator('main button', { hasText: opts.destination }).click();
  for (const f of opts.flags ?? []) await page.locator('main button', { hasText: f }).click();
  await page.getByRole('button', { name: '▶ 持ち物リストを作成' }).click();
  await expect(page.getByText(/\d+\/\d+ 完了/)).toBeVisible();
}

const item = (page: Page, label: string) => page.locator('main label').filter({ hasText: label });

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
});

test('子どもの年齢が生年月日から出て、日がたつと年齢と持ち物が切り替わる', async ({ page }) => {
  await open(page);
  await addChild(page, 'たろう', { y: 2025, m: 12, d: 20 });
  await expect(page.getByText('11ヶ月・乳児')).toBeVisible();
  await expect(page.getByText('🍼 オムツ・ミルクモード')).toBeVisible();
  await addAdult(page, 'ママ');
  await generate(page, ['ママ', 'たろう']);
  await expect(item(page, 'おくるみ')).toBeVisible();

  // 1 歳の誕生日を過ぎると幼児になり、おくるみ（乳児だけ）は出なくなる
  await open(page, new Date('2026-12-20T10:00:00+09:00'));
  await tab(page, 'メンバー').click();
  await expect(page.getByText('1歳・幼児')).toBeVisible();
  await tab(page, 'リスト').click();
  await expect(item(page, 'オムツ')).toBeVisible();
  await expect(item(page, 'おくるみ')).toHaveCount(0);
});

test('名前が空、または生年月日が未来なら登録できない', async ({ page }) => {
  await open(page);
  const messages: string[] = [];
  page.on('dialog', (d) => {
    messages.push(d.message());
    void d.accept();
  });
  await tab(page, 'メンバー').click();
  await page.getByRole('button', { name: '追加する' }).click();
  await page.getByPlaceholder('名前（例: パパ・長男）').fill('はなこ');
  await page.getByRole('button', { name: '子ども', exact: true }).click();
  const selects = page.locator('main select');
  await selects.nth(0).selectOption('2026');
  await selects.nth(1).selectOption('12');
  await selects.nth(2).selectOption('17'); // 明日
  await page.getByRole('button', { name: '追加する' }).click();
  // 2 月 30 日のようなない日付も登録できない
  await selects.nth(1).selectOption('2');
  await selects.nth(2).selectOption('30');
  await page.getByRole('button', { name: '追加する' }).click();
  expect(messages).toEqual([
    '名前を入力してください',
    '生年月日が不正、または未来日です',
    '生年月日が不正、または未来日です',
  ]);
  await expect(page.getByText('まだメンバーがいません。')).toBeVisible();
});

test('メンバーを編集・削除できる', async ({ page }) => {
  await open(page);
  await addAdult(page, 'パパ');
  await page.getByRole('button', { name: '編集' }).click();
  await expect(page.getByText('メンバーを編集')).toBeVisible();
  await page.getByPlaceholder('名前（例: パパ・長男）').fill('おとうさん');
  await page.getByRole('button', { name: '更新する' }).click();
  await expect(page.locator('main').getByText('おとうさん', { exact: true })).toBeVisible();
  await expect(page.getByText('1名')).toBeVisible();

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: '削除' }).click();
  await expect(page.getByText('まだメンバーがいません。')).toBeVisible();
});

test('大人 1 名と子どもならワンオペモードで、リュックと抱っこ紐が出る', async ({ page }) => {
  await open(page);
  await addAdult(page, 'ママ');
  await addChild(page, 'じろう', { y: 2025, m: 6, d: 1 }); // 1 歳 6 ヶ月
  await generate(page, ['ママ', 'じろう']);
  await expect(page.getByText('🎒 ワンオペモード')).toBeVisible();
  await expect(page.getByText('👥 荷物分担案')).toHaveCount(0);
  await expect(item(page, 'リュックサック（両手を空ける）')).toBeVisible();
  await expect(item(page, '抱っこ紐')).toBeVisible();
  // オムツの枚数は ceil(時間 / 2) + 2。既定の 3 時間なら 4 枚
  await expect(item(page, 'オムツ')).toContainText('4枚');
  await expect(page.getByText('公園 ・ 3時間')).toBeVisible();
});

test('大人 2 名以上なら荷物分担案が出て、ワンオペモードは出ない', async ({ page }) => {
  await open(page);
  await addAdult(page, 'ママ');
  await addAdult(page, 'パパ');
  await addChild(page, 'じろう', { y: 2025, m: 6, d: 1 });
  await generate(page, ['ママ', 'パパ', 'じろう']);
  await expect(page.getByText('👥 荷物分担案')).toBeVisible();
  await expect(page.getByText('ママ：メインバッグ（リュック）')).toBeVisible();
  await expect(page.getByText('パパ：サブバッグ')).toBeVisible();
  await expect(page.getByText('🎒 ワンオペモード')).toHaveCount(0);
});

test('ベビーカーを使う子どもがいると、動線メモがピン留めされる', async ({ page }) => {
  await open(page);
  await addAdult(page, 'ママ');
  await addChild(page, 'さぶろう', { y: 2026, m: 3, d: 1 }, { stroller: true });
  // 条件の「ベビーカーを利用」を押していなくても、子どもの設定から付く
  await generate(page, ['ママ', 'さぶろう'], { destination: '屋内施設' });
  await expect(page.getByText('動線メモ（現地で確認）')).toBeVisible();
  await expect(page.getByText('エレベーター優先ルートを事前確認')).toBeVisible();
  await expect(page.getByText('ベビーカー預かり・通路の広さを確認')).toBeVisible();
});

test('大人だけで公園なら、動線メモもモードの案内も出ない', async ({ page }) => {
  await open(page);
  await addAdult(page, 'わたし');
  await generate(page, ['わたし']);
  await expect(page.getByText('動線メモ（現地で確認）')).toHaveCount(0);
  await expect(page.getByText('🎒 ワンオペモード')).toHaveCount(0);
  await expect(page.getByText('👥 荷物分担案')).toHaveCount(0);
  await expect(item(page, 'オムツ')).toHaveCount(0);
});

test('行く人を選ばずに作ろうとすると止まる', async ({ page }) => {
  await open(page);
  await addAdult(page, 'わたし');
  await tab(page, '持ち物を作る').click();
  page.once('dialog', (d) => {
    expect(d.message()).toBe('行く人を1名以上選んでください');
    void d.accept();
  });
  await page.getByRole('button', { name: '▶ 持ち物リストを作成' }).click();
  await expect(page.getByText('③ 滞在時間')).toBeVisible();
});

test('持ち物のチェックが数に反映され、再読み込みしても残る。全解除できる', async ({ page }) => {
  await open(page);
  await addAdult(page, 'わたし');
  await generate(page, ['わたし']);
  const progress = page.getByText(/\d+\/\d+ 完了/);
  const total = Number((await progress.textContent())!.match(/\/(\d+)/)![1]);
  expect(total).toBeGreaterThan(0);
  await item(page, '水筒').locator('input').check();
  await expect(progress).toHaveText(`1/${total} 完了`);
  await page.reload();
  // 再読み込みすると最初のタブ（メンバー）に戻る
  await tab(page, 'リスト').click();
  await expect(page.getByText(`1/${total} 完了`)).toBeVisible();
  await expect(item(page, '水筒').locator('input')).toBeChecked();
  await page.getByRole('button', { name: 'チェックを全解除' }).click();
  await expect(page.getByText(`0/${total} 完了`)).toBeVisible();
});

test('オフラインでも再読み込みして使える（Service Worker）', async ({ page, context }) => {
  await open(page);
  await addAdult(page, 'わたし');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await tab(page, 'メンバー').click();
  await expect(page.locator('main').getByText('わたし', { exact: true })).toBeVisible();
  await context.setOffline(false);
});
