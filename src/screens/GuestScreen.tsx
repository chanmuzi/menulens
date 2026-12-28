/**
 * 친구 화면: 공유 링크·QR(#s=<id>)로 연 사람이 보는 결과 화면. 초대 코드 없이 열리고 LLM 을 부르지 않는다.
 * 서버 사본을 받아 결과 화면을 보기 전용 틀로 그린다(보고 있는 메뉴와 담은 수량은 보낸 사람과 주고받는다).
 * 공유가 끝났거나 시간이 지나면 안내 화면으로 바뀐다. 기록은 남기지 않는다.
 */
import { useCallback, useEffect, useState } from 'react';
import type { ImageMode, Rate, Scan } from '../types';
import { fetchRate } from '../lib/api';
import { fromShared } from '../lib/shareScan';
import { fetchShare, ShareError } from '../lib/shareApi';
import { dropGuest, guestState, saveGuestOrder, saveGuestRound } from '../lib/shareStore';
import { loadImageMode, loadRate, saveImageMode, saveRate } from '../lib/storage';
import { ResultScreen, type ResultView } from './ResultScreen';
import { useT } from '../i18n';

type Gone = 'ended' | 'expired' | 'error';
type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'gone'; readonly reason: Gone }
  | { readonly status: 'ready'; readonly title: string; readonly expiresAt: number; readonly batch: readonly Scan[] };

const noop = (): void => undefined;

export const GuestScreen = ({ id }: { readonly id: string }) => {
  const t = useT();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [view, setView] = useState<ResultView>('overlay');
  const [showMarks, setShowMarks] = useState(true);
  const [mode, setMode] = useState<ImageMode>(() => loadImageMode());
  const [rate, setRate] = useState<Rate | null>(() => loadRate());
  /** 다시 받기(사진이 더 붙었거나, 아직 올라오는 중이거나, 다시 시도) */
  const [tick, setTick] = useState(0);
  const refetch = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (rate) return;
    fetchRate().then((r) => { saveRate(r); setRate(r); }).catch(() => { /* 환율 없이도 동작 */ });
  }, [rate]);

  useEffect(() => {
    let alive = true;
    void fetchShare(id).then((bundle) => {
      if (!alive) return;
      const batch = bundle.scans.flatMap((raw) => { const s = fromShared(raw, id); return s ? [s] : []; });
      // 내가 안 보는 사이 보낸 사람이 주문했어요·비우기를 눌렀으면 내 수량도 비운 채로 연다
      if (bundle.round > guestState(id).round) { saveGuestOrder(id, {}); saveGuestRound(id, bundle.round); }
      setLoad({ status: 'ready', title: bundle.title, expiresAt: bundle.expiresAt, batch });
    }).catch((e: unknown) => {
      if (!alive) return;
      const code = e instanceof ShareError ? e.code : 'network';
      setLoad((cur) => {
        if (code === 'ended' || code === 'gone') return { status: 'gone', reason: code === 'ended' ? 'ended' : 'expired' };
        // 보고 있던 화면은 연결이 잠깐 끊겨도 그대로 둔다
        return cur.status === 'ready' ? cur : { status: 'gone', reason: 'error' };
      });
    });
    return () => { alive = false; };
  }, [id, tick]);

  const batch = load.status === 'ready' ? load.batch : [];
  const empty = load.status === 'ready' && batch.length === 0;
  // 보낸 사람이 아직 사진을 올리는 중이면 잠깐 뒤에 다시 받는다
  useEffect(() => {
    if (!empty) return;
    const timer = window.setTimeout(refetch, 3000);
    return () => window.clearTimeout(timer);
  }, [empty, tick, refetch]);

  const onGone = useCallback((reason: 'ended' | 'expired') => {
    // 끝난 공유에 담아 둔 내 수량과 참가자 id 는 이 기기에서 지운다
    dropGuest(id);
    setLoad({ status: 'gone', reason });
  }, [id]);

  if (load.status === 'loading' || empty) {
    return <div className="app" style={{ alignItems: 'center', justifyContent: 'center' }}><p role="status" className="dot" style={{ fontSize: 15 }}>{empty ? t.share.guest.preparing : t.share.guest.loading}<span className="blink">▌</span></p></div>;
  }
  if (load.status === 'gone') {
    const g = t.share.guest;
    const [title, body] = load.reason === 'ended' ? [g.endedTitle, g.endedBody] : load.reason === 'expired' ? [g.expiredTitle, g.expiredBody] : [g.errorTitle, g.errorBody];
    return (
      <div className="app" style={{ alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center' }}>
        <div aria-hidden="true" className="frame" style={{ width: 72, height: 72, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '4px 4px 0 var(--ink)' }}>
          <svg width="36" height="36" viewBox="0 0 10 10"><path fill="currentColor" d="M3 1h4v1h1v2H7V2H3v2H2V2h1zM1 4h8v5H1zM4 5v2h2V5z" /></svg>
        </div>
        <h1 className="dot" style={{ margin: 0, fontSize: 18, fontWeight: 400 }}>{title}</h1>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--body)', maxWidth: 300 }}>{body}</p>
        {load.reason === 'error' && <button type="button" className="btn" onClick={() => { setLoad({ status: 'loading' }); refetch(); }}>{t.share.retry}</button>}
      </div>
    );
  }
  const current = batch.find((s) => s.id === currentId) ?? batch[0]!;
  return (
    <ResultScreen key={batch[0]!.id} scan={current} batch={batch} view={view} onView={setView} showMarks={showMarks} onShowMarks={setShowMarks}
      title={load.title} onRename={noop} onSwitch={setCurrentId} onAdd={undefined} rate={rate} mode={mode} onMode={(m) => { saveImageMode(m); setMode(m); }}
      onBack={noop} backLabel="" originalFiles={batch.map(() => null)}
      guest={{ id, expiresAt: load.expiresAt, scanIds: batch.map((s) => s.id), onGone, onScanIds: refetch }} />
  );
};
