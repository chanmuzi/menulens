/** 같이 보기(공유)의 순수 규칙: 수량 합치기, 보고 있는 메뉴, 남은 시간, 링크, 공유용 사본. 값 import 가 없어 node 로 바로 검사한다. 저장·통신은 shareStore.ts·shareApi.ts, 받은 사본 → 화면용 스캔은 shareScan.ts (검사: scripts/bench/share_test.ts) */
import type { Scan } from '../types';
import type { BatchOrder, Order } from './order';

/** 보고 있는 곳: 사진과 (마지막으로 누른) 항목 */
export type ShareView = { readonly scanId: string; readonly itemId: string | null };
/** 같이 보는 다른 사람. fresh 는 방금까지 화면을 열어 둔 사람(떠난 사람의 수량은 남고, 「보는 중」 표시만 빠진다) */
export type Peer = { readonly pid: string; readonly host: boolean; readonly view: ShareView | null; readonly order: BatchOrder; readonly fresh: boolean };
/** 내가 연 공유(이 기기에 기억). key 는 묶음의 첫 사진 id, pid 는 이 공유에서의 내 참가자 id(기기 id 와 다르다: 친구에게 보인다), round 는 주문했어요·비우기마다 올라가는 차수 */
export type ShareRef = { readonly id: string; readonly key: string; readonly pid: string; readonly title: string; readonly expiresAt: number; readonly scanIds: readonly string[]; readonly round: number };

/** 서버가 본 마지막 시각에서 이만큼 지나면 떠난 것으로 본다(갱신 주기의 네 배쯤) */
export const FRESH_MS = 12_000;
/** 서로의 상태를 주고받는 주기 */
export const POLL_MS = 2_500;

/** 여러 사람의 수량을 사진·항목별로 더한다 */
export const sumOrders = (orders: readonly BatchOrder[]): BatchOrder => {
  const out: Record<string, Record<string, number>> = {};
  for (const bo of orders) for (const [scanId, o] of Object.entries(bo)) for (const [itemId, qty] of Object.entries(o)) {
    if (qty <= 0) continue;
    out[scanId] = { ...(out[scanId] ?? {}), [itemId]: (out[scanId]?.[itemId] ?? 0) + qty };
  }
  return out;
};
/** 다른 사람들이 담은 수량의 합 */
export const peersOrder = (peers: readonly Peer[]): BatchOrder => sumOrders(peers.map((p) => p.order));
/** 지금 같이 보고 있는 사람 수 */
export const freshCount = (peers: readonly Peer[]): number => peers.filter((p) => p.fresh).length;
/** 이 사진에서 다른 사람이 보고 있는 항목 id */
export const viewedItems = (peers: readonly Peer[], scanId: string): ReadonlySet<string> =>
  new Set(peers.flatMap((p) => (p.fresh && p.view?.scanId === scanId && p.view.itemId ? [p.view.itemId] : [])));
/** 다른 사람이 보고 있는 사진 id(지금 내 사진은 뺀다) */
export const otherPhotos = (peers: readonly Peer[], scanId: string): readonly string[] =>
  [...new Set(peers.flatMap((p) => (p.fresh && p.view && p.view.scanId !== scanId ? [p.view.scanId] : [])))];

/** 남은 시간(시간·분, 내림). 지났으면 0 */
export const remaining = (expiresAt: number, now: number): { readonly hours: number; readonly minutes: number } => {
  const min = Math.max(0, Math.floor((expiresAt - now) / 60_000));
  return { hours: Math.floor(min / 60), minutes: min % 60 };
};

const HASH_RE = /^#s=([A-Za-z0-9_-]{8,64})$/;
/** 공유 링크. id 는 주소의 # 뒤에 두어 서버 기록에 남지 않는다 */
export const shareUrl = (origin: string, id: string): string => `${origin}/#s=${id}`;
export const shareIdFrom = (hash: string): string | null => HASH_RE.exec(hash)?.[1] ?? null;
export const shareImageUrl = (id: string, scanId: string): string => `/api/share?id=${encodeURIComponent(id)}&img=${encodeURIComponent(scanId)}`;

/** 서버에 맡길 사본: 사진·썸네일은 따로 올리므로 빼고, OCR 단어는 글자 영역 계산에 쓰는 상자만 남긴다 */
export const toShared = (scan: Scan): Scan => ({ ...scan, imageDataUrl: '', thumb: null, words: scan.words.map((w) => ({ ...w, t: '' })) });

/** 한 사진의 같이 보기 표시에 쓰는 값: 친구가 보는 항목, 친구가 담은 수량, 합친 수량 */
export type Together = { readonly viewing: ReadonlySet<string>; readonly theirs: Order; readonly total: Order };
export const togetherOf = (peers: readonly Peer[], mine: BatchOrder, scanId: string): Together => {
  const theirs = peersOrder(peers);
  return { viewing: viewedItems(peers, scanId), theirs: theirs[scanId] ?? {}, total: sumOrders([mine, theirs])[scanId] ?? {} };
};
