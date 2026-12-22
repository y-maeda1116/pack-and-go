// プロパティベーステスト（fast-check）。別途の検証で確かめた性質を、実装そのものに当てる。
// 境界（hours の 1・12、割り算の 4 の倍数の前後、分担案の 6・7・12・13 件）は生成器に混ぜる。
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ITEM_RULES } from '../src/data/itemRules';
import { evaluateExpr } from '../src/logic/expr';
import { buildContext, generateItems, type GeneratedItem } from '../src/logic/evaluate';
import { buildSharingPlan } from '../src/logic/plan';
import type { DestinationId, Flag, ItemCategory, Member } from '../src/types';

const TODAY = new Date(2025, 5, 20);

// ---------- 1. 式の評価器 ----------

/** 式の木。割り算は ceil / floor の中だけに現れる（データの式と同じ形）。 */
type E =
  | { k: 'num'; n: number }
  | { k: 'hours' }
  | { k: 'add'; a: E; b: E }
  | { k: 'ceilDiv'; a: E; b: E }
  | { k: 'floorDiv'; a: E; b: E }
  | { k: 'max'; a: E; b: E }
  | { k: 'min'; a: E; b: E };

const exprArb: fc.Arbitrary<E> = fc.letrec<{ e: E }>((tie) => ({
  e: fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant('num' as const), n: fc.integer({ min: 0, max: 20 }) }) },
    { weight: 3, arbitrary: fc.constant<E>({ k: 'hours' }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant('add' as const), a: tie('e'), b: tie('e') }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant('ceilDiv' as const), a: tie('e'), b: tie('e') }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant('floorDiv' as const), a: tie('e'), b: tie('e') }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant('max' as const), a: tie('e'), b: tie('e') }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant('min' as const), a: tie('e'), b: tie('e') }) },
  ),
})).e.map((e) => e);

const show = (e: E): string => {
  switch (e.k) {
    case 'num':
      return String(e.n);
    case 'hours':
      return 'hours';
    case 'add':
      return `(${show(e.a)} + ${show(e.b)})`;
    case 'ceilDiv':
      return `ceil((${show(e.a)}) / (${show(e.b)}))`;
    case 'floorDiv':
      return `floor((${show(e.a)}) / (${show(e.b)}))`;
    case 'max':
      return `max(${show(e.a)}, ${show(e.b)})`;
    case 'min':
      return `min(${show(e.a)}, ${show(e.b)})`;
  }
};

/** モデル: 自然数で評価。0 で割ると 0 になる（実装の仕様）。 */
const model = (e: E, h: number): number => {
  switch (e.k) {
    case 'num':
      return e.n;
    case 'hours':
      return h;
    case 'add':
      return model(e.a, h) + model(e.b, h);
    case 'ceilDiv': {
      const y = model(e.b, h);
      return y === 0 ? 0 : Math.floor((model(e.a, h) + y - 1) / y);
    }
    case 'floorDiv': {
      const y = model(e.b, h);
      return y === 0 ? 0 : Math.floor(model(e.a, h) / y);
    }
    case 'max':
      return Math.max(model(e.a, h), model(e.b, h));
    case 'min':
      return Math.min(model(e.a, h), model(e.b, h));
  }
};

// 滞在時間: 1〜12 のどれか。両端を多めに混ぜる
const hoursArb = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(1, 3, 4, 5, 7, 8, 12) },
  { weight: 2, arbitrary: fc.integer({ min: 1, max: 12 }) },
);

describe('PBT: 式の評価器（evaluateExpr）', () => {
  it('ceil / floor / max / min を含む式が、モデルと同じ値を返す（失敗しない）', () => {
    fc.assert(
      fc.property(exprArb, hoursArb, (e, h) => {
        expect(evaluateExpr(show(e), h)).toBe(model(e, h));
      }),
      { numRuns: 1000 },
    );
  });

  it('max(1, floor(hours / k)) は、どの時間・どの k でも評価でき 1 以上の整数', () => {
    fc.assert(
      fc.property(hoursArb, fc.integer({ min: 1, max: 12 }), (h, k) => {
        const n = evaluateExpr(`max(1, floor(hours / ${k}))`, h);
        expect(Number.isInteger(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(1);
        expect(n).toBe(Math.max(1, Math.floor(h / k)));
      }),
      { numRuns: 300 },
    );
  });

  it('持ち物ルールの qty.expr は、1〜12 時間のどれでも評価でき、1 以上の整数になる', () => {
    const exprs = ITEM_RULES.flatMap((r) => (r.qty ? [r.qty.expr] : []));
    expect(exprs.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(fc.constantFrom(...exprs), hoursArb, (expr, h) => {
        const n = evaluateExpr(expr, h);
        expect(Number.isInteger(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(1);
      }),
      { numRuns: 200 },
    );
  });

  it('生成した持ち物の注記は、{n} が空にならず数字で埋まる', () => {
    fc.assert(
      fc.property(scenarioArb, ({ members, destination, hours, flags }) => {
        const ctx = buildContext(
          members,
          { selectedMemberIds: members.map((m) => m.id), destination, hours, flags },
          TODAY,
        );
        for (const it of generateItems(ITEM_RULES, ctx)) {
          const rule = ITEM_RULES.find((r) => r.id === it.ruleId);
          if (rule?.qty) {
            expect(it.note).toMatch(/\d/);
            expect(it.note).not.toContain('{n}');
          }
        }
      }),
      { numRuns: 300 },
    );
  });
});

// ---------- 2. 持ち物の id と分担案 ----------

const BIRTHS = [
  '2025-05-01', // 乳児
  '2025-01-01', // 乳児
  '2024-01-15', // 幼児
  '2021-06-10', // 未就学
  '2017-01-01', // 学童
];

const scenarioArb = fc
  .record({
    adults: fc.integer({ min: 0, max: 4 }),
    childBirths: fc.array(fc.constantFrom(...BIRTHS), { minLength: 0, maxLength: 5 }),
    destination: fc.constantFrom<DestinationId>('park', 'theme_park', 'indoor', 'seaside', 'outdoor'),
    hours: hoursArb,
    flags: fc.subarray<Flag>(['stroller', 'car', 'night']),
    ids: fc.uniqueArray(fc.uuid(), { minLength: 9, maxLength: 9 }),
  })
  .map(({ adults, childBirths, destination, hours, flags, ids }) => {
    const members: Member[] = [];
    for (let i = 0; i < adults; i++) members.push({ id: ids[i] as string, type: 'adult', name: `大人${i}` });
    childBirths.forEach((b, i) =>
      members.push({ id: ids[4 + i] as string, type: 'child', name: `子${i}`, birthDate: b }),
    );
    return { members, destination, hours, flags };
  });

const toCtx = (s: { members: Member[]; destination: DestinationId; hours: number; flags: Flag[] }) =>
  buildContext(
    s.members,
    { selectedMemberIds: s.members.map((m) => m.id), destination: s.destination, hours: s.hours, flags: s.flags },
    TODAY,
  );

describe('PBT: 持ち物の id', () => {
  it('ルール id が重複せず、メンバーが重複しなければ、生成した持ち物の id は重複しない', () => {
    const ruleIds = ITEM_RULES.map((r) => r.id);
    expect(new Set(ruleIds).size).toBe(ruleIds.length);
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const items = generateItems(ITEM_RULES, toCtx(s));
        const ids = items.map((i) => i.id);
        expect(new Set(ids).size).toBe(ids.length);
      }),
      { numRuns: 500 },
    );
  });
});




// 重い系・軽い系の件数。6・7・12・13 などの境界を多めに混ぜる
const countArb = fc.oneof(
  { weight: 2, arbitrary: fc.constantFrom(0, 1, 5, 6, 7, 11, 12, 13, 18) },
  { weight: 2, arbitrary: fc.integer({ min: 0, max: 24 }) },
);

const syntheticItems = fc
  .record({ heavy: countArb, light: countArb, dup: fc.boolean() })
  .chain(({ heavy, light, dup }) =>
    fc.shuffledSubarray(
      Array.from({ length: heavy + light }, (_, i) => i),
      { minLength: heavy + light, maxLength: heavy + light },
    ).map((order) => {
      const items: GeneratedItem[] = order.map((i) => {
        const isHeavy = i < heavy;
        const category = isHeavy ? (['baby', 'food', 'common'] as const)[i % 3] : (['destination', 'mode'] as const)[i % 2];
        return { id: `r${i}`, ruleId: `r${i}`, label: `item${i}`, category: category as ItemCategory };
      });
      // 1 人ずつのルールは同じ ruleId で複数件になる（分担案では 1 つにまとめる）
      return dup ? [...items, ...items.map((it, n) => ({ ...it, id: `${it.id}::m${n}` }))] : items;
    }),
  );

describe('PBT: 荷物分担案（buildSharingPlan）', () => {
  const adults: Member[] = [
    { id: 'a1', type: 'adult', name: 'A' },
    { id: 'a2', type: 'adult', name: 'B' },
  ];

  it('どの持ち物も（ルールごとに 1 つ）どちらかのバッグにちょうど 1 回入る', () => {
    fc.assert(
      fc.property(syntheticItems, (items) => {
        const ctx = buildContext(adults, { selectedMemberIds: ['a1', 'a2'], destination: 'park', hours: 4, flags: [] }, TODAY);
        const plan = buildSharingPlan(ctx, items);
        expect(plan).not.toBeNull();
        const placed = (plan?.roles ?? []).flatMap((r) => r.items).sort();
        const expected = [...new Map(items.map((i) => [i.ruleId, i.label])).values()].sort();
        expect(placed).toEqual(expected);
        // メインは重い系の先頭 6 つまで
        expect(plan?.roles[0]?.items.length).toBeLessThanOrEqual(6);
      }),
      { numRuns: 500 },
    );
  });

  it('実際のルールから作った分担案でも、持ち物の取りこぼし・重複が無い', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const ctx = toCtx(s);
        const items = generateItems(ITEM_RULES, ctx);
        const plan = buildSharingPlan(ctx, items);
        if (ctx.mode !== 'multi-adult') {
          expect(plan).toBeNull();
          return;
        }
        const placed = (plan?.roles ?? []).flatMap((r) => r.items).sort();
        const expected = [...new Map(items.map((i) => [i.ruleId, i.label])).values()].sort();
        expect(placed).toEqual(expected);
      }),
      { numRuns: 500 },
    );
  });

});
