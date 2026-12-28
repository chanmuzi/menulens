/** 같이 보기 시트(보낸 사람): 열기 전에는 설명과 시작 버튼, 연 뒤에는 QR·링크·남은 시간·공유 끝내기. 기기 한도에 걸리면 내 공유 목록에서 끝낼 수 있다 */
import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { QrCode } from '../components/QrCode';
import { freshCount, remaining, shareUrl } from '../lib/share';
import { endShareKeeping, ShareError } from '../lib/shareApi';
import type { ShareRef } from '../lib/share';
import { dropShare, loadShares } from '../lib/shareStore';
import type { ShareSession } from '../lib/useShare';
import { useNow } from '../lib/useNow';
import { useBackLayer } from '../lib/backNav';
import { useT } from '../i18n';

type Props = { readonly share: ShareSession; readonly title: string; readonly onClose: () => void };

export const ShareSheet = ({ share, title, onClose }: Props) => {
  const t = useT();
  useBackLayer(true, onClose);
  // 주기마다 다시 그리되 시각은 그릴 때 읽는다(방금 연 공유도 바로 맞는 값)
  useNow(30_000);
  const now = Date.now();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** 기기 한도 안내에서 끝낸 공유(목록에서 바로 빼 보인다) */
  const [, setEnded] = useState(0);
  const url = share.shareId ? shareUrl(window.location.origin, share.shareId) : '';
  const left = share.expiresAt ? remaining(share.expiresAt, now) : null;
  const friends = freshCount(share.peers);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 클립보드 불가 */ } };
  const canSend = typeof navigator.share === 'function';
  const send = () => { void navigator.share({ title: t.share.sendText(title), url }).catch(() => { /* 취소 */ }); };
  const errorText = share.error ? (t.share.errors[share.error] ?? t.share.errors.network) : null;
  const mine = share.error === 'device_full' ? loadShares() : [];
  // 끝내기에 실패하면(연결 끊김) 서버에 남아 있으니 목록에서 빼지 않는다. 이미 없어진 공유는 뺀다
  const endOther = (ref: ShareRef) => {
    void endShareKeeping(ref).then(() => true, (e: unknown) => e instanceof ShareError && (e.code === 'ended' || e.code === 'gone'))
      .then((done) => { if (done) { dropShare(ref.id); setEnded((n) => n + 1); share.retry(); } });
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="share-title" style={{ position: 'fixed', inset: 0, zIndex: 25, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <button type="button" aria-label={t.common.close} onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(42,33,27,.45)', border: 0, cursor: 'pointer' }} />
      <div style={{ position: 'relative', width: '100%', maxWidth: 480, maxHeight: '88dvh', overflow: 'auto', background: 'var(--paper-2)', borderTop: '3px solid var(--ink)', padding: '12px 20px calc(20px + var(--safe-bottom))', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div aria-hidden="true" style={{ width: 40, height: 4, background: 'var(--paper-dark)', alignSelf: 'center' }} />
        <div id="share-title" className="dot" style={{ fontSize: 18 }}>{t.share.sheetTitle}</div>

        {!share.live && <>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--body)' }}>{t.share.intro}</p>
          <ul style={{ margin: 0, padding: '10px 12px 10px 28px', border: '2px solid var(--ink)', background: 'var(--paper)', fontSize: 13, lineHeight: 1.7 }}>
            {t.share.rules.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </>}

        {share.live && <>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <QrCode text={url} size={208} label={t.share.qrAlt} />
            <span className="muted small" style={{ textAlign: 'center' }}>{t.share.scanHint}</span>
          </div>
          <div role="status" className="dot" style={{ fontSize: 13, textAlign: 'center', lineHeight: 1.6 }}>
            {friends > 0 ? t.share.friends(friends) : t.share.waiting}{left && ` · ${t.share.remaining(left.hours, left.minutes)}`}
            {share.uploaded < share.uploadable && !share.error && <><br /><span className="muted">{t.share.uploading(share.uploaded, share.uploadable)}<span className="blink">▌</span></span></>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={() => void copy()} style={{ flex: 1 }}>{copied ? t.common.copied : t.share.copyLink}</button>
            {canSend && <button type="button" className="btn btn--primary" onClick={send} style={{ flex: 1, fontWeight: 600 }}>{t.share.sendLink}</button>}
          </div>
        </>}

        {errorText && (
          <div role="alert" style={{ padding: '10px 12px', border: '2px dashed var(--vermilion)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, lineHeight: 1.5 }}>{errorText}</span>
            {mine.length > 0 && <>
              <span className="dot small">{t.share.myShares}</span>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {mine.map((s) => { const l = remaining(s.expiresAt, now); return (
                  <li key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}><span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{s.title}</span><span className="muted" style={{ fontSize: 11 }}>{t.share.remaining(l.hours, l.minutes)}</span></span>
                    <button type="button" className="btn" onClick={() => endOther(s)} style={{ minHeight: 36, padding: '0 10px' }}>{t.share.endThis}</button>
                  </li>
                ); })}
              </ul>
            </>}
            {share.live && share.error !== 'end_failed' && <button type="button" className="btn" onClick={share.retry} style={{ minHeight: 36 }}>{t.share.retry}</button>}
          </div>
        )}

        {!share.live && <button type="button" className="btn btn--primary" disabled={share.busy} onClick={share.start} style={{ fontWeight: 600 }}>{share.busy ? t.share.starting : t.share.start}</button>}
        {share.live && <button type="button" className="btn" disabled={share.busy} onClick={() => setConfirming(true)}>{share.busy ? t.share.ending : t.share.end}</button>}
        <button type="button" className="btn btn--quiet" onClick={onClose}>{t.common.close}</button>
      </div>
      {confirming && <ConfirmDialog title={t.share.endTitle} body={t.share.endBody} confirmLabel={t.share.endConfirm} onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); share.end(); }} />}
    </div>
  );
};
