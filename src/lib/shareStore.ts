/** 같이 보기의 기기 저장(localStorage): 기기 id, 내가 연 공유 목록, 친구로 들어간 공유의 참가자 id·차수·담은 수량. 실패해도 앱이 동작하게 감싼다 */
import type { BatchOrder } from './order';
import type { ShareRef } from './share';

const KEY = { device: 'menulens.deviceId', shares: 'menulens.shares', guest: (id: string) => `menulens.guest.${id}`, guestOrder: (id: string) => `menulens.guest.${id}.order` } as const;

const read = <T,>(key: string): T | null => { try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; } };
const write = (key: string, value: unknown): void => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 무시 */ } };

/** 추측할 수 없는 22자 id */
export const randomId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** 이 기기의 id. 공유를 연 기기만 사진을 올리고 끝낼 수 있게 서버가 대조한다(친구에게는 가지 않는다) */
export const deviceId = (): string => {
  const saved = read<string>(KEY.device);
  if (saved) return saved;
  const id = randomId();
  write(KEY.device, id);
  return id;
};

/** 내가 연 공유 중 아직 시간이 남은 것 */
export const loadShares = (now: number = Date.now()): readonly ShareRef[] => (read<ShareRef[]>(KEY.shares) ?? []).filter((s) => s.expiresAt > now);
export const saveShare = (ref: ShareRef): void => write(KEY.shares, [ref, ...loadShares().filter((s) => s.id !== ref.id)]);
export const dropShare = (id: string): void => write(KEY.shares, loadShares().filter((s) => s.id !== id));
/** 이 묶음(첫 사진 id)으로 연 공유 */
export const shareFor = (key: string): ShareRef | null => loadShares().find((s) => s.key === key) ?? null;

/** 친구로 들어간 공유에서의 내 참가자 id 와 마지막으로 본 차수. 다시 열어도 같은 사람으로 이어진다 */
export type GuestState = { readonly pid: string; readonly round: number };
export const guestState = (shareId: string): GuestState => {
  const saved = read<GuestState>(KEY.guest(shareId));
  if (saved && typeof saved.pid === 'string') return { pid: saved.pid, round: saved.round ?? 0 };
  const fresh = { pid: randomId(), round: 0 };
  write(KEY.guest(shareId), fresh);
  return fresh;
};
export const saveGuestRound = (shareId: string, round: number): void => write(KEY.guest(shareId), { ...guestState(shareId), round });
/**
 * 친구로 들어간 공유에서 내가 담은 수량. 내 기록의 수량(menulens.order.<사진>)과 다른 자리에 둔다:
 * 사본의 사진 id 가 보낸 사람 기록의 id 와 같아서, 보낸 사람이 자기 링크를 같은 브라우저에서 열면 같은 키를 쓰게 된다
 */
export const loadGuestOrder = (shareId: string): BatchOrder => read<BatchOrder>(KEY.guestOrder(shareId)) ?? {};
export const saveGuestOrder = (shareId: string, order: BatchOrder): void => write(KEY.guestOrder(shareId), order);
export const dropGuest = (shareId: string): void => { try { localStorage.removeItem(KEY.guest(shareId)); localStorage.removeItem(KEY.guestOrder(shareId)); } catch { /* 무시 */ } };
