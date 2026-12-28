/**
 * 같이 보기(공유) 규칙 검사: 서버의 한도·입력 검사(api/_lib/shareRules.ts)와 화면의 수량 합치기·표시·링크(src/lib/share.ts).
 * 실행: node --experimental-strip-types --import ./scripts/bench/register-ts.mjs --test scripts/bench/share_test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanOrder, cleanView, isId, isJpeg, isScanId, limitError, MAX_PER_DEVICE, MAX_TOTAL, visibleOrder } from '../../api/_lib/shareRules.ts';
import { freshCount, otherPhotos, peersOrder, remaining, shareIdFrom, shareUrl, sumOrders, shareImageUrl, togetherOf, toShared, viewedItems, type Peer } from '../../src/lib/share.ts';
import type { Scan } from '../../src/types.ts';

const peer = (over: Partial<Peer>): Peer => ({ pid: 'p', host: false, view: null, order: {}, fresh: true, ...over });

test('한도: 기기당 3개가 먼저 걸리고, 전체 20개가 차면 다른 기기도 거절한다', () => {
  const mine = Array.from({ length: MAX_PER_DEVICE }, (_, i) => `devA|s${i}`);
  assert.equal(limitError(mine.slice(0, 2), 'devA'), null);
  assert.equal(limitError(mine, 'devA'), 'device_full');
  assert.equal(limitError(mine, 'devB'), null);
  const all = Array.from({ length: MAX_TOTAL }, (_, i) => `dev${i}|s${i}`);
  assert.equal(limitError(all, 'devNew'), 'server_full');
  // 기기 id 가 다른 기기 id 의 앞부분이어도 섞어 세지 않는다
  assert.equal(limitError(['devAB|1', 'devAB|2', 'devAB|3'], 'devA'), null);
});

test('id 는 Redis 키에 들어갈 글자만 받는다', () => {
  assert.equal(isId('abcDEF_-12345678'), true);
  assert.equal(isId('short'), false);
  assert.equal(isId('has:colon:12345'), false);
  assert.equal(isId('has*star*12345'), false);
  assert.equal(isId(12345678), false);
  // 사진 id 는 짧아도 되지만 글자 종류는 같다
  assert.equal(isScanId('s-1'), true);
  assert.equal(isScanId('a:b'), false);
  assert.equal(isScanId(''), false);
  assert.equal(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), true);
  assert.equal(isJpeg(new TextEncoder().encode('<html>')), false);
});

test('받은 수량은 1~99 정수만 남기고 줄 수를 제한한다', () => {
  assert.deepEqual(cleanOrder({ a: { '0:1': 2, '0:2': 0, '0:3': -1, '0:4': 1.5, '0:5': 500, '0:6': 'x' }, b: 'no', c: {} }), { a: { '0:1': 2, '0:5': 99 } });
  assert.deepEqual(cleanOrder(null), {});
  const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`0:${i}`, 1]));
  assert.equal(Object.keys(cleanOrder({ a: many }).a ?? {}).length, 200);
});

test('보고 있는 곳은 사진 id 가 있어야 하고 항목은 없어도 된다', () => {
  assert.deepEqual(cleanView({ scanId: 'a', itemId: '0:1' }), { scanId: 'a', itemId: '0:1' });
  assert.deepEqual(cleanView({ scanId: 'a' }), { scanId: 'a', itemId: null });
  assert.equal(cleanView({ itemId: '0:1' }), null);
  assert.equal(cleanView('a'), null);
});

test('지난 차수에 담은 수량은 다른 사람에게 빈 것으로 보인다', () => {
  const state = { host: false, view: null, order: { a: { '0:1': 2 } }, round: 1, seen: 0 };
  assert.deepEqual(visibleOrder(state, 1), { a: { '0:1': 2 } });
  assert.deepEqual(visibleOrder(state, 2), {});
});

test('수량 합치기: 사람별 수량을 사진·항목별로 더한다', () => {
  const mine = { a: { '0:1': 1 }, b: {} };
  const peers = [peer({ order: { a: { '0:1': 2, '0:2': 1 } } }), peer({ pid: 'q', fresh: false, order: { c: { '0:9': 1 } } })];
  assert.deepEqual(peersOrder(peers), { a: { '0:1': 2, '0:2': 1 }, c: { '0:9': 1 } });
  assert.deepEqual(sumOrders([mine, peersOrder(peers)]), { a: { '0:1': 3, '0:2': 1 }, c: { '0:9': 1 } });
  assert.deepEqual(mine, { a: { '0:1': 1 }, b: {} }, '입력은 바꾸지 않는다');
});

test('보는 중 표시는 지금 열어 둔 사람만, 수량은 떠난 사람 것도 남는다', () => {
  const peers = [
    peer({ view: { scanId: 'a', itemId: '0:1' }, order: { a: { '0:1': 1 } } }),
    peer({ pid: 'q', fresh: false, view: { scanId: 'a', itemId: '0:2' }, order: { a: { '0:2': 2 } } }),
    peer({ pid: 'r', view: { scanId: 'b', itemId: null } }),
  ];
  assert.equal(freshCount(peers), 2);
  assert.deepEqual([...viewedItems(peers, 'a')], ['0:1']);
  assert.deepEqual(otherPhotos(peers, 'a'), ['b']);
  const t = togetherOf(peers, { a: { '0:1': 1 } }, 'a');
  assert.deepEqual(t.theirs, { '0:1': 1, '0:2': 2 });
  assert.deepEqual(t.total, { '0:1': 2, '0:2': 2 });
});

test('남은 시간은 분 단위로 내리고 지나면 0', () => {
  assert.deepEqual(remaining(24 * 3600_000, 48 * 60_000 + 1), { hours: 23, minutes: 11 });
  assert.deepEqual(remaining(1000, 5000), { hours: 0, minutes: 0 });
});

test('링크: id 는 # 뒤에 두고, 모양이 다르면 읽지 않는다', () => {
  const url = shareUrl('https://example.test', 'abcDEF_-12345678');
  assert.equal(url, 'https://example.test/#s=abcDEF_-12345678');
  assert.equal(shareIdFrom(new URL(url).hash), 'abcDEF_-12345678');
  assert.equal(shareIdFrom('#s=short'), null);
  assert.equal(shareIdFrom('#other'), null);
  assert.equal(shareIdFrom(''), null);
});

test('공유용 사본에는 사진·썸네일·OCR 글자가 없고, 사진은 주소로 읽는다', () => {
  const scan = { id: 'scan-1234', imageDataUrl: 'data:image/jpeg;base64,AAAA', thumb: 'data:thumb', words: [{ id: 1, t: '唐揚げ', box: [1, 2, 3, 4] }], items: [], status: 'done' } as unknown as Scan;
  const shared = toShared(scan);
  assert.equal(shared.imageDataUrl, '');
  assert.equal(shared.thumb, null);
  assert.deepEqual(shared.words, [{ id: 1, t: '', box: [1, 2, 3, 4] }]);
  assert.equal(scan.imageDataUrl, 'data:image/jpeg;base64,AAAA', '원본은 바꾸지 않는다');
  assert.equal(shareImageUrl('shareid-12345678', 'scan-1234'), '/api/share?id=shareid-12345678&img=scan-1234');
});
