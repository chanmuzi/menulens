/**
 * 주문한 것(src/lib/orderHistory.ts) 검사: 차수 더하기·빼기(순수), 사진별 저장과 시각으로 다시 묶기, 합친 것, 깨진 저장 값.
 * 실행: node --experimental-strip-types --import ./scripts/bench/register-ts.mjs --test scripts/bench/order_history_test.ts
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// 브라우저 localStorage 대신 메모리(저장·읽기 검사에만 쓴다)
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v); },
  removeItem: (k: string) => { mem.delete(k); },
};
const { combinedOrder, loadRounds, saveRounds, withoutRound, withRound } = await import('../../src/lib/orderHistory.ts');

beforeEach(() => mem.clear());

test('차수를 더하면 시각 순서, 빈 사진은 빠지고 합친 것은 수량을 더한다', () => {
  let rounds = withRound([], { a: { '0:1': 2, '0:2': 1 }, b: {} }, 100);
  rounds = withRound(rounds, { a: { '0:1': 1 }, b: { '0:9': 3 } }, 200);
  assert.deepEqual(rounds, [{ at: 100, order: { a: { '0:1': 2, '0:2': 1 } } }, { at: 200, order: { a: { '0:1': 1 }, b: { '0:9': 3 } } }]);
  assert.deepEqual(combinedOrder(rounds), { a: { '0:1': 3, '0:2': 1 }, b: { '0:9': 3 } });
  assert.equal(mem.size, 0, '계산 함수는 저장하지 않는다');
});

test('담은 것이 없으면 차수를 만들지 않는다', () => {
  assert.deepEqual(withRound([], { a: {} }, 100), []);
});

test('사진별로 저장하고 읽으면 시각으로 다시 묶인다, 차수가 없는 사진은 키를 지운다', () => {
  let rounds = withRound([], { a: { '0:1': 1 } }, 100);
  rounds = withRound(rounds, { a: { '0:2': 1 }, b: { '0:3': 1 } }, 200);
  saveRounds(['a', 'b'], rounds);
  assert.deepEqual(loadRounds(['a', 'b']), rounds);
  rounds = withoutRound(rounds, 200);
  saveRounds(['a', 'b'], rounds);
  assert.deepEqual(loadRounds(['a', 'b']).map((r) => r.at), [100]);
  assert.equal(mem.has('menulens.ordered.b'), false);
});

test('깨진 저장 값은 무시한다', () => {
  mem.set('menulens.ordered.a', '{not json');
  mem.set('menulens.ordered.b', JSON.stringify([{ at: 'x' }, { at: 5, items: { '0:1': 1 } }]));
  assert.deepEqual(loadRounds(['a', 'b']), [{ at: 5, order: { b: { '0:1': 1 } } }]);
});
