/**
 * 같이 보기 세션(결과 화면용 훅). 보낸 사람과 친구가 같은 훅을 쓴다.
 * - 보낸 사람: 공유를 열고(start) 끝난 사진을 올리고, 끝낸다(end). 연 공유는 기기에 기억해 기록에서 다시 열어도 이어진다.
 * - 친구: 링크의 공유 id 로 들어온다(guest). 차수가 올라가면(보낸 사람이 주문했어요·비우기) 자기 수량을 비운다.
 * 둘 다 POLL_MS 마다 내 상태(보는 곳·담은 수량)를 보내고 다른 사람들의 상태를 받는다. 화면이 가려져 있으면 쉰다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Scan } from '../types';
import type { BatchOrder } from './order';
import { FRESH_MS, peersOrder, POLL_MS, type Peer, type ShareRef, type ShareView } from './share';
import { createShare, endShare, sendLive, ShareError, uploadScan, type LiveReply } from './shareApi';
import { dropShare, guestState, randomId, saveGuestRound, saveShare, shareFor } from './shareStore';

/** 친구로 들어온 공유. onGone: 끝났거나 시간이 지남, onScanIds: 사진 목록이 바뀜(보낸 사람이 사진을 더 붙임) */
export type GuestShare = { readonly id: string; readonly expiresAt: number; readonly scanIds: readonly string[]; readonly onGone: (reason: 'ended' | 'expired') => void; readonly onScanIds: (ids: readonly string[]) => void };

type Args = {
  readonly guest: GuestShare | undefined;
  readonly batch: readonly Scan[];
  readonly title: string;
  readonly view: ShareView | null;
  readonly order: BatchOrder;
  /** 공유가 끝날 때 친구가 담은 수량을 내 주문서로 옮긴다(보낸 사람만) */
  readonly onAbsorb: (theirs: BatchOrder) => void;
  /** 차수가 올라가 내 수량을 비워야 한다(친구만) */
  readonly onReset: () => void;
};

export type ShareSession = {
  /** 같이 보는 중인가(보낸 사람은 공유를 연 뒤, 친구는 항상) */
  readonly live: boolean;
  readonly isGuest: boolean;
  readonly shareId: string | null;
  readonly expiresAt: number | null;
  readonly peers: readonly Peer[];
  /** 여는 중·끝내는 중 */
  readonly busy: boolean;
  /** 마지막 실패(서버 error 값 또는 network·upload·end_failed). 없으면 null */
  readonly error: string | null;
  /** 올린 사진 수와 올릴 사진 수(다 읽은 사진 기준) */
  readonly uploaded: number;
  readonly uploadable: number;
  readonly start: () => void;
  readonly end: () => void;
  /** 실패한 사진 올리기를 다시 */
  readonly retry: () => void;
  /** 주문했어요·비우기: 차수를 올려 친구들의 수량도 비운다 */
  readonly nextRound: () => void;
};

const toPeers = (reply: LiveReply, round: number): readonly Peer[] =>
  reply.peers.map((p) => ({ pid: p.pid, host: p.host, view: p.view, order: reply.round >= round ? p.order : {}, fresh: reply.now - p.seen < FRESH_MS }));

export const useShare = ({ guest, batch, title, view, order, onAbsorb, onReset }: Args): ShareSession => {
  const key = batch[0]?.id ?? '';
  const [ref, setRef] = useState<ShareRef | null>(() => (guest ? null : shareFor(key)));
  const [guestRound, setGuestRound] = useState(() => (guest ? guestState(guest.id).round : 0));
  const [peers, setPeers] = useState<readonly Peer[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 올리기에 실패한 사진(다시 시도를 누를 때까지 건너뛴다) */
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());

  const shareId = guest?.id ?? ref?.id ?? null;
  const round = guest ? guestRound : (ref?.round ?? 0);
  // 친구의 참가자 id 는 처음 한 번만 읽는다(저장이 안 되는 브라우저에서 렌더마다 새 id 가 되지 않게)
  const [guestPid] = useState(() => (guest ? guestState(guest.id).pid : ''));
  const pid = guest ? guestPid : (ref?.pid ?? '');
  const refNow = useRef(ref);
  refNow.current = ref;
  // 주기 호출은 그때의 최신 값을 읽는다(값이 바뀔 때마다 주기를 다시 걸지 않는다)
  const latest = useRef({ view, order, round, peers, onAbsorb, onReset, guest });
  latest.current = { view, order, round, peers, onAbsorb, onReset, guest };

  const keep = useCallback((next: ShareRef) => { saveShare(next); setRef(next); }, []);
  /** 공유가 사라졌다(끝냄·시간 지남): 친구가 담은 수량을 내 주문서로 옮기고 잊는다 */
  const forget = useCallback((id: string) => {
    latest.current.onAbsorb(peersOrder(latest.current.peers));
    dropShare(id);
    setRef(null);
    setPeers([]);
  }, []);

  // 상태 주고받기
  const kick = useRef<() => void>(() => undefined);
  /** 친구: 다시 받기를 청한 사진 목록. 받는 데 주기보다 오래 걸려도 같은 목록으로 거듭 청하지 않는다(청할 때마다 앞선 받기가 버려져 끝내 못 받는다) */
  const asked = useRef('');
  useEffect(() => {
    if (!shareId) return;
    let alive = true;
    let timer: number | null = null;
    let running = false;
    const tick = async (): Promise<void> => {
      if (!alive || running || document.hidden) return;
      running = true;
      const cur = latest.current;
      try {
        const reply = await sendLive(shareId, !cur.guest, { pid, view: cur.view, order: cur.order, round: cur.round });
        if (!alive) return;
        if (cur.guest) {
          if (reply.round > cur.round) { saveGuestRound(shareId, reply.round); setGuestRound(reply.round); cur.onReset(); }
          const ids = reply.scanIds.join('|');
          if (ids !== cur.guest.scanIds.join('|') && ids !== asked.current) { asked.current = ids; cur.guest.onScanIds(reply.scanIds); }
        }
        setPeers(toPeers(reply, latest.current.round));
      } catch (e) {
        if (!alive) return;
        const code = e instanceof ShareError ? e.code : 'network';
        if (code === 'ended' || code === 'gone') {
          if (cur.guest) cur.guest.onGone(code === 'ended' ? 'ended' : 'expired'); else forget(shareId);
          return;
        }
        // 그 밖의 실패(연결 끊김 등)는 다음 주기에 다시 한다
      } finally { running = false; }
    };
    const loop = (): void => { void tick().finally(() => { if (alive) timer = window.setTimeout(loop, POLL_MS); }); };
    kick.current = () => { void tick(); };
    const onVisible = (): void => { if (!document.hidden) void tick(); };
    document.addEventListener('visibilitychange', onVisible);
    loop();
    return () => { alive = false; if (timer !== null) window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); kick.current = () => undefined; };
  }, [shareId, pid, forget]);

  // 내가 뭔가 바꾸면(보는 메뉴·수량·차수) 주기를 기다리지 않고 곧 보낸다
  const mine = JSON.stringify([view, order, round]);
  useEffect(() => {
    if (!shareId) return;
    const t = window.setTimeout(() => kick.current(), 250);
    return () => window.clearTimeout(t);
  }, [mine, shareId]);

  // 보낸 사람: 다 읽은 사진 중 아직 안 올린 것을 차례로 올린다(공유 뒤에 붙인 사진도)
  const ready = batch.filter((s) => s.status === 'done');
  const pending = ref ? ready.filter((s) => !ref.scanIds.includes(s.id) && !failed.has(s.id)) : [];
  const nextUpload = pending[0] ?? null;
  const nextId = nextUpload?.id ?? null;
  useEffect(() => {
    if (!ref || !nextUpload) return;
    let alive = true;
    void uploadScan(ref.id, nextUpload).then(() => {
      // 그 사이 차수가 올라갔을 수 있으니 최신 것에 더한다
      const cur = refNow.current;
      if (alive && cur && cur.id === ref.id) keep({ ...cur, scanIds: [...cur.scanIds, nextUpload.id] });
    }).catch((e: unknown) => {
      if (!alive) return;
      const code = e instanceof ShareError ? e.code : 'upload';
      if (code === 'ended' || code === 'gone') { forget(ref.id); return; }
      setFailed((f) => new Set([...f, nextUpload.id]));
      setError(code === 'network' ? 'upload' : code);
    });
    return () => { alive = false; };
    // 올릴 사진이 바뀔 때만 다시 건다(묶음은 매 렌더 새 배열)
  }, [ref?.id, nextId]);

  const start = useCallback(() => {
    if (guest || ref || busy || !key) return;
    setBusy(true);
    setError(null);
    void createShare(title).then((made) => {
      keep({ id: made.id, key, pid: randomId(), title, expiresAt: made.expiresAt, scanIds: [], round: 0 });
    }).catch((e: unknown) => setError(e instanceof ShareError ? e.code : 'network')).finally(() => setBusy(false));
  }, [guest, ref, busy, key, title, keep]);

  const end = useCallback(() => {
    if (!ref || busy) return;
    setBusy(true);
    setError(null);
    void endShare(ref.id).then(() => forget(ref.id)).catch((e: unknown) => {
      const code = e instanceof ShareError ? e.code : 'network';
      // 이미 없으면 끝난 것으로 본다. 그 밖(연결 끊김)은 서버에 남아 있으니 잊지 않고 다시 누르게 한다
      if (code === 'ended' || code === 'gone') forget(ref.id); else setError('end_failed');
    }).finally(() => setBusy(false));
  }, [ref, busy, forget]);

  const retry = useCallback(() => { setError(null); setFailed(new Set()); }, []);

  const nextRound = useCallback(() => {
    if (!ref) return;
    keep({ ...ref, round: ref.round + 1 });
    // 서버가 차수를 올릴 때까지 친구 수량이 남아 보이지 않게 여기서 먼저 비운다
    setPeers((ps) => ps.map((p) => ({ ...p, order: {} })));
  }, [ref, keep]);

  return {
    live: shareId !== null, isGuest: guest !== undefined, shareId, expiresAt: guest?.expiresAt ?? ref?.expiresAt ?? null, peers,
    busy, error, uploaded: ref ? ready.filter((s) => ref.scanIds.includes(s.id)).length : 0, uploadable: ready.length,
    start, end, retry, nextRound,
  };
};
