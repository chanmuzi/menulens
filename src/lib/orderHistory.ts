/**
 * 주문한 것(차수별 주문 기록). 주문서의 「주문했어요」가 지금 담은 수량을 한 차수로 남기고 주문서를 비운다.
 * 비운 뒤에도 그 식당에서 무엇을 먹었는지 보고 다시 담을 수 있게 하려는 것(사용자 요청 2026-12-26).
 * 저장은 주문 수량(order.ts)과 같은 방식으로 사진(스캔)별 localStorage 키 `menulens.ordered.<scanId>`. 한 차수가 묶음의 여러 사진에 걸치면
 * 사진마다 같은 시각(at)으로 남기고, 읽을 때 시각으로 다시 묶는다. 기록을 지우면 storage.ts 가 이 키도 함께 지운다.
 * order.ts 와 같이 계산(withRound·withoutRound)은 순수 함수, 저장(saveRounds)은 ResultScreen 의 effect 한 곳에서.
 */
import type { Order, BatchOrder } from './order';

/** 사진 한 장에 남는 한 차수: 주문한 시각과 항목 id → 수량 */
type StoredRound = { readonly at: number; readonly items: Order };
/** 묶음 전체의 한 차수: 시각과 사진 id → 항목 id → 수량 */
export type Round = { readonly at: number; readonly order: BatchOrder };

export const ORDERED_PREFIX = 'menulens.ordered.';
const KEY = (scanId: string) => `${ORDERED_PREFIX}${scanId}`;

const isRound = (v: unknown): v is StoredRound => {
  if (!v || typeof v !== 'object') return false;
  const r = v as { at?: unknown; items?: unknown };
  return typeof r.at === 'number' && !!r.items && typeof r.items === 'object';
};

const loadScan = (scanId: string): readonly StoredRound[] => {
  try {
    const raw = localStorage.getItem(KEY(scanId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isRound) : [];
  } catch { return []; }
};
const saveScan = (scanId: string, rounds: readonly StoredRound[]): void => {
  try { if (rounds.length === 0) localStorage.removeItem(KEY(scanId)); else localStorage.setItem(KEY(scanId), JSON.stringify(rounds)); } catch { /* 저장 불가(사생활 모드 등)는 무시 */ }
};

/** 묶음 사진 전부의 차수를 시각으로 묶어 오래된 것부터 */
export const loadRounds = (scanIds: readonly string[]): readonly Round[] => {
  const byAt = new Map<number, Record<string, Order>>();
  for (const id of scanIds) {
    for (const r of loadScan(id)) byAt.set(r.at, { ...(byAt.get(r.at) ?? {}), [id]: r.items });
  }
  return [...byAt.entries()].sort(([a], [b]) => a - b).map(([at, order]) => ({ at, order }));
};

/** 비어 있지 않은 사진만 남긴 묶음 수량 */
const nonEmpty = (bo: BatchOrder): BatchOrder => Object.fromEntries(Object.entries(bo).filter(([, o]) => Object.keys(o).length > 0));

/** 지금 담은 수량을 새 차수로 더한다. 담은 것이 없으면 그대로 돌려준다 */
export const withRound = (rounds: readonly Round[], bo: BatchOrder, at: number): readonly Round[] => {
  const order = nonEmpty(bo);
  if (Object.keys(order).length === 0) return rounds;
  return [...rounds.filter((r) => r.at !== at), { at, order }].sort((a, b) => a.at - b.at);
};

/** 한 차수를 뺀다(잘못 누른 「주문했어요」 되돌리기) */
export const withoutRound = (rounds: readonly Round[], at: number): readonly Round[] => rounds.filter((r) => r.at !== at);

/** 묶음 사진마다 그 사진에 걸친 차수만 저장한다. 차수가 없는 사진은 키를 지운다 */
export const saveRounds = (scanIds: readonly string[], rounds: readonly Round[]): void => {
  for (const id of scanIds) {
    saveScan(id, rounds.flatMap((r) => (r.order[id] ? [{ at: r.at, items: r.order[id]! }] : [])));
  }
};

/** 모든 차수를 더한 수량(「합친 것」) */
export const combinedOrder = (rounds: readonly Round[]): BatchOrder =>
  rounds.reduce<BatchOrder>((acc, r) => {
    const next: Record<string, Order> = { ...acc };
    for (const [id, items] of Object.entries(r.order)) {
      const cur: Record<string, number> = { ...(next[id] ?? {}) };
      for (const [item, q] of Object.entries(items)) cur[item] = (cur[item] ?? 0) + q;
      next[id] = cur;
    }
    return next;
  }, {});
