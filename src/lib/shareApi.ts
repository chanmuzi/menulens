/** 같이 보기 서버(/api/share) 호출. 실패는 ShareError(code) 로 던진다: 서버가 준 error 값 또는 network */
import type { Scan } from '../types';
import { loadBatchOrder, saveBatchOrder, type BatchOrder } from './order';
import { getAccessCode } from './storage';
import { sumOrders, toShared, type ShareRef, type ShareView } from './share';
import { deviceId, dropShare, loadShares } from './shareStore';
import { shrinkForShare } from './shareImage';

export class ShareError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); }
}

const hostHeaders = (): Record<string, string> => ({ 'x-access-code': getAccessCode() ?? '', 'x-share-device': deviceId() });
const call = async (url: string, init: RequestInit): Promise<Response> => {
  let res: Response;
  try { res = await fetch(url, init); } catch { throw new ShareError('network', 0); }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ShareError(data.error ?? 'network', res.status);
  }
  return res;
};
const at = (id: string, extra = ''): string => `/api/share?id=${encodeURIComponent(id)}${extra}`;

export const createShare = async (title: string): Promise<{ readonly id: string; readonly expiresAt: number }> => {
  const res = await call('/api/share', { method: 'POST', headers: { ...hostHeaders(), 'content-type': 'application/json' }, body: JSON.stringify({ device: deviceId(), title }) });
  return (await res.json()) as { id: string; expiresAt: number };
};

/** 사진을 먼저 올리고 결과를 올린다(결과가 올라가야 친구에게 보이므로 그때 사진이 이미 있다) */
export const uploadScan = async (id: string, scan: Scan): Promise<void> => {
  const blob = await shrinkForShare(scan.imageDataUrl);
  const q = encodeURIComponent(scan.id);
  await call(at(id, `&img=${q}`), { method: 'PUT', headers: { ...hostHeaders(), 'content-type': 'image/jpeg' }, body: blob });
  await call(at(id, `&scan=${q}`), { method: 'PUT', headers: { ...hostHeaders(), 'content-type': 'application/json' }, body: JSON.stringify(toShared(scan)) });
};

export type SharedBundle = { readonly title: string; readonly expiresAt: number; readonly round: number; readonly scans: readonly unknown[] };
export const fetchShare = async (id: string): Promise<SharedBundle> => (await (await call(at(id), {})).json()) as SharedBundle;

export type LiveReply = {
  readonly now: number; readonly expiresAt: number; readonly round: number; readonly scanIds: readonly string[];
  readonly peers: ReadonlyArray<{ readonly pid: string; readonly host: boolean; readonly view: ShareView | null; readonly order: BatchOrder; readonly seen: number }>;
};
/** 내 상태(보는 곳·담은 수량)를 보내고 다른 사람들의 상태를 받는다. 보낸 사람은 기기 id 를 함께 보낸다 */
export const sendLive = async (id: string, host: boolean, body: { readonly pid: string; readonly view: ShareView | null; readonly order: BatchOrder; readonly round: number }): Promise<LiveReply> => {
  const headers = { 'content-type': 'application/json', ...(host ? { 'x-share-device': deviceId() } : {}) };
  return (await (await call(at(id, '&live=1'), { method: 'POST', headers, body: JSON.stringify(body) })).json()) as LiveReply;
};

export const endShare = async (id: string): Promise<void> => { await call(at(id), { method: 'DELETE', headers: hostHeaders() }); };

/**
 * 화면에 열려 있지 않은 내 공유를 끝낸다(기기 한도 안내의 「끝내기」). 끝내기 전에 친구가 담은 수량을 한 번 받아
 * 그 기록의 내 주문서에 더해 둔다(친구 수량은 서버 사본에만 있어 지우면 사라진다). 받지 못해도 끝내기는 한다
 */
export const endShareKeeping = async (ref: ShareRef): Promise<void> => {
  const ids = [...new Set([ref.key, ...ref.scanIds])];
  const mine = loadBatchOrder(ids);
  const reply = await sendLive(ref.id, true, { pid: ref.pid, view: null, order: mine, round: ref.round }).catch(() => null);
  await endShare(ref.id);
  if (reply) saveBatchOrder(sumOrders([mine, ...reply.peers.map((p) => p.order)]));
};

/** 기록을 지울 때 그 사진으로 연 공유도 끝낸다(ids 가 없으면 전부). 서버 사본이 24시간을 기다리지 않고 바로 지워진다. 실패해도 기록 지우기는 막지 않는다 */
export const endSharesOf = (scanIds: readonly string[] | null): void => {
  for (const s of loadShares()) {
    if (scanIds && !scanIds.includes(s.key) && !s.scanIds.some((x) => scanIds.includes(x))) continue;
    dropShare(s.id);
    void endShare(s.id).catch(() => { /* 남아도 24시간 뒤에 사라진다 */ });
  }
};
