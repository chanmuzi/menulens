/** 같이 보는 중 배너: 초록 점, 친구 수, 남은 시간. 보낸 사람은 누르면 공유 시트(QR·끝내기)가 열린다. 친구 화면에서는 표시만 한다 */
import { freshCount, otherPhotos, remaining, type Peer } from '../lib/share';
import { useNow } from '../lib/useNow';
import { useT } from '../i18n';

type Props = { readonly expiresAt: number; readonly peers: readonly Peer[]; /** 지금 보는 사진과 묶음의 사진 id(친구가 다른 사진을 보고 있으면 번호로 알린다) */ readonly scanId: string; readonly scanIds: readonly string[]; readonly onOpen?: () => void };

export const ShareBanner = ({ expiresAt, peers, scanId, scanIds, onOpen }: Props) => {
  const t = useT();
  // 주기마다 다시 그리되 시각은 그릴 때 읽는다(방금 연 공유도 바로 맞는 값)
  useNow(30_000);
  const now = Date.now();
  const left = remaining(expiresAt, now);
  const friends = freshCount(peers);
  const elsewhere = otherPhotos(peers, scanId).map((id) => scanIds.indexOf(id) + 1).filter((n) => n > 0);
  const text = [t.share.live, friends > 0 ? t.share.friends(friends) : t.share.waiting, t.share.remaining(left.hours, left.minutes)].join(' · ');
  const body = (
    <>
      <span aria-hidden="true" style={{ width: 10, height: 10, flexShrink: 0, background: friends > 0 ? '#5FBF84' : 'var(--muted)' }} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left' }}>
        <span className="dot" style={{ fontSize: 12, lineHeight: 1.3 }}>{text}</span>
        {elsewhere.length > 0 && <span style={{ fontSize: 11, opacity: .85 }}>{t.share.friendOnPhoto(elsewhere[0]!)}</span>}
      </span>
      {onOpen && <span aria-hidden="true" className="dot" style={{ fontSize: 12, flexShrink: 0 }}>QR ▸</span>}
    </>
  );
  const style = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 12px', background: 'var(--ink)', color: 'var(--paper)', border: 0 } as const;
  return onOpen
    ? <button type="button" aria-label={`${t.share.bannerAria}: ${text}`} onClick={onOpen} style={{ ...style, cursor: 'pointer' }}>{body}</button>
    : <div role="status" style={style}>{body}</div>;
};
