/** 주문 문구 시트: 담은 목록·합계, 직원에게 보여줄 원문(크게), 앱 언어 글자로 읽는 발음, 뜻. 복사·비우기·주문했어요. 묶음이면 줄마다 어느 사진에서 담았는지 번호를 단다. 아래에 「주문한 것」(차수별 기록). */
import { useEffect, useState } from 'react';
import type { Rate, Scan } from '../types';
import { formatConverted, formatMoney, formatPrice } from '../lib/money';
import { buildOrderText, linesCurrency, linesLang, total, totalCount, type BatchOrder, type OrderLine } from '../lib/order';
import { QtyStepper } from '../components/QtyStepper';
import type { Round } from '../lib/orderHistory';
import { OrderHistory } from './OrderHistory';
import { useT } from '../i18n';
import { useBackLayer } from '../lib/backNav';

type Props = {
  readonly lines: readonly OrderLine[];
  readonly rate: Rate | null;
  readonly batch: readonly Scan[];
  /** 주문한 것(차수별). 비어 있으면 아래 영역이 없다 */
  readonly rounds: readonly Round[];
  readonly onQty: (scanId: string, id: string, qty: number) => void;
  readonly onClear: () => void;
  /** 지금 담은 것을 한 차수로 남기고 비운다 */
  readonly onOrdered: () => void;
  readonly onAddAgain: (scanId: string, itemId: string) => void;
  readonly onRemoveRound: (at: number) => void;
  readonly onClose: () => void;
  /** 같이 보는 중: 내가 담은 수량. 줄의 수량(lines)은 친구 것까지 합친 값이고, 스테퍼는 내 몫만 바꾼다(친구 몫은 「친구 ×N」) */
  readonly mine?: BatchOrder;
  /** 친구 화면: 비우기·주문했어요가 없다(기록은 보낸 사람의 휴대폰에만 남는다) */
  readonly guest?: boolean;
};

export const OrderSheet = ({ lines, rate, batch, rounds, onQty, onClear, onOrdered, onAddAgain, onRemoveRound, onClose, mine, guest = false }: Props) => {
  const photos = batch.length;
  const hasCart = lines.length > 0;
  const t = useT();
  // 시스템 뒤로 가기(안드로이드 뒤로 버튼, Safari 스와이프)와 Escape 는 화면을 옮기기 전에 이것부터 닫는다
  useBackLayer(true, onClose);
  const [big, setBig] = useState(false);
  // 크게 보기는 시트 위의 한 겹: 뒤로 가기는 먼저 주문서로 돌아온다
  useBackLayer(big, () => setBig(false));
  const [copied, setCopied] = useState(false);
  // 담은 것도 주문한 것도 없으면 닫는다(주문했어요로 비워도 주문한 것은 남아 시트가 열려 있다)
  useEffect(() => { if (lines.length === 0 && rounds.length === 0) onClose(); }, [lines.length, rounds.length, onClose]);

  const text = buildOrderText(lines);
  const [sum, hasUnknown] = total(lines);
  const currency = linesCurrency(lines);
  const lang = linesLang(lines);
  // 원문이 일본어면 세리프(jp) 글꼴. 한국어 원문은 기본 글꼴
  const srcClass = lang.src === 'ja' ? 'jp' : undefined;
  const converted = formatConverted(sum, currency, rate);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text.src); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 클립보드 불가 */ }
  };

  if (big) {
    // 직원에게 보여주는 화면: 원문만 크게
    return (
      <div role="dialog" aria-modal="true" aria-label={t.order.bigAria} style={{ position: 'fixed', inset: 0, zIndex: 30, background: 'var(--paper-2)', display: 'flex', flexDirection: 'column', padding: 'calc(16px + var(--safe-top)) 24px calc(16px + var(--safe-bottom))', gap: 16 }}>
        <div lang={lang.src} className={srcClass} style={{ flex: 1, fontSize: 30, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflow: 'auto', display: 'flex', alignItems: 'center', fontWeight: lang.src === 'ja' ? undefined : 600 }}>{text.src}</div>
        <button type="button" className="btn" onClick={() => setBig(false)}>{t.order.backFromBig}</button>
      </div>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="order-title" style={{ position: 'fixed', inset: 0, zIndex: 25, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <button type="button" aria-label={t.common.close} onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(42,33,27,.45)', border: 0, cursor: 'pointer' }} />
      <div style={{ position: 'relative', width: '100%', maxWidth: 480, maxHeight: '88dvh', overflow: 'auto', background: 'var(--paper-2)', borderTop: '3px solid var(--ink)', padding: '12px 20px calc(20px + var(--safe-bottom))', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div aria-hidden="true" style={{ width: 40, height: 4, background: 'var(--paper-dark)', alignSelf: 'center' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div id="order-title" className="dot" style={{ fontSize: 18 }}>{t.order.title}{hasCart && <span className="muted" style={{ fontSize: 13 }}> · {t.order.countSuffix(totalCount(lines))}</span>}</div>
          {hasCart && !guest && <button type="button" className="btn btn--quiet" onClick={onClear} style={{ minHeight: 32, padding: '0 6px' }}>{t.order.clear}</button>}
        </div>
        {!hasCart && <p className="muted small" style={{ margin: 0, padding: 14, border: '2px dashed var(--muted)', textAlign: 'center', lineHeight: 1.6 }}>{t.order.cartEmpty}</p>}
        {hasCart && <>

        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {lines.map(({ scanId, photo, item, qty }) => {
            const my = mine ? (mine[scanId]?.[item.id] ?? 0) : qty;
            return (
            <li key={`${scanId}/${item.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.tr}</div>
                <div className={`${lang.src === 'ja' ? 'jp ' : ''}muted`} style={{ fontSize: 12, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name} · {formatPrice(item, currency)}</span>
                  {photos > 1 && <span className="dot" style={{ flexShrink: 0, fontSize: 10, padding: '0 4px', lineHeight: '16px', background: 'var(--ink)', color: 'var(--paper)' }}>{t.order.photoN(photo)}</span>}
                  {qty > my && <span className="dot" style={{ flexShrink: 0, fontSize: 10, padding: '0 4px', lineHeight: '14px', border: '1px solid var(--vermilion)', color: 'var(--vermilion-dark)' }}>{t.share.friendQty(qty - my)}</span>}
                </div>
              </div>
              <QtyStepper qty={my} onChange={(q) => onQty(scanId, item.id, q)} label={item.tr} size="small" />
            </li>
            );
          })}
        </ul>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '2px dashed var(--ink)', paddingTop: 10 }}>
          <span className="dot" style={{ fontSize: 14 }}>{t.order.total}{hasUnknown ? ` ${t.order.excludeNoPrice}` : ''}</span>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span className="dot" style={{ fontSize: 20, color: 'var(--vermilion)' }}>{formatMoney(sum, currency)}</span>
            {converted && <span className="muted" style={{ fontSize: 12 }}>{converted}</span>}
          </span>
        </div>

        <div style={{ background: 'var(--paper-dark)', border: '2px solid var(--ink)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="dot small" style={{ color: 'var(--vermilion)' }}>{t.order.showStaff}</span>
          <p lang={lang.src} className={srcClass} style={{ margin: 0, fontSize: 17, lineHeight: 1.5, whiteSpace: 'pre-wrap', fontWeight: lang.src === 'ja' ? undefined : 600 }}>{text.src}</p>
          {text.pron && <p style={{ margin: 0, fontSize: 13, fontWeight: 500, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{text.pron}</p>}
          {lang.src !== lang.dst && <p className="muted small" style={{ margin: 0, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{text.tr}</p>}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn" onClick={() => void copy()} style={{ flex: 1 }}>{copied ? t.common.copied : t.order.copyPhrase(lang.src)}</button>
          <button type="button" className="btn btn--primary" onClick={() => setBig(true)} style={{ flex: 1, fontWeight: 600 }}>{t.order.showBig}</button>
        </div>
          {/* 주문을 마쳤으면 지금 담은 것을 「주문한 것」 한 차수로 남기고 비운다(추가 주문을 새로 담을 수 있게) */}
          {!guest && <button type="button" className="btn" aria-label={t.order.orderedAria} onClick={onOrdered} style={{ fontWeight: 600 }}>✓ {t.order.ordered}</button>}
        </>}

        {rounds.length > 0 && <OrderHistory batch={batch} rounds={rounds} photos={photos} onAddAgain={onAddAgain} onRemoveRound={onRemoveRound} />}
        <button type="button" className="btn btn--quiet" onClick={onClose}>{t.common.close}</button>
      </div>
    </div>
  );
};
