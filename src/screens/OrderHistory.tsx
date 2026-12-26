/** 주문서 시트 아래의 「주문한 것」: 합친 것과 차수별(1차·2차…) 보기, 줄마다 다시 담기, 차수 지우기. 세 번째 네 번째 주문에도 앞 기록이 섞이지 않게 차수로 나눠 본다. */
import { useState } from 'react';
import type { Scan } from '../types';
import { formatMoney } from '../lib/money';
import { batchLines, linesCurrency, total, totalCount } from '../lib/order';
import { combinedOrder, type Round } from '../lib/orderHistory';
import { timeLabel } from '../lib/when';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useT } from '../i18n';

type Props = {
  readonly batch: readonly Scan[];
  readonly rounds: readonly Round[];
  /** 묶음의 사진 수. 2장 이상이면 줄에 「사진 N」 표시 */
  readonly photos: number;
  readonly onAddAgain: (scanId: string, itemId: string) => void;
  readonly onRemoveRound: (at: number) => void;
};

/** 'all' = 합친 것, 숫자 = 그 차수의 시각 */
type View = 'all' | number;

export const OrderHistory = ({ batch, rounds, photos, onAddAgain, onRemoveRound }: Props) => {
  const t = useT();
  const [view, setView] = useState<View>('all');
  const [confirmAt, setConfirmAt] = useState<number | null>(null);
  // 고른 차수가 지워졌으면 합친 것으로
  const roundIdx = view === 'all' ? -1 : rounds.findIndex((r) => r.at === view);
  const active: View = roundIdx < 0 ? 'all' : view;
  const order = active === 'all' ? combinedOrder(rounds) : rounds[roundIdx]!.order;
  const lines = batchLines(batch, order);
  const all = batchLines(batch, combinedOrder(rounds));
  const currency = linesCurrency(all);
  const [allSum] = total(all);
  const [sum] = total(lines);
  const confirmIdx = confirmAt === null ? -1 : rounds.findIndex((r) => r.at === confirmAt);

  return (
    <section aria-labelledby="history-title" style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '2px solid var(--ink)', paddingTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span id="history-title" className="dot" style={{ fontSize: 16 }}>{t.order.history}</span>
        <span className="muted small">{t.order.historyTotal(totalCount(all), formatMoney(allSum, currency))}</span>
      </div>
      <div className="filters" role="group" aria-label={t.order.historyView}>
        <button type="button" className="seg__btn" aria-pressed={active === 'all'} onClick={() => setView('all')}>{t.order.historyAll}</button>
        {rounds.map((r, i) => (
          <button key={r.at} type="button" className="seg__btn" aria-pressed={active === r.at} onClick={() => setView(r.at)}>{t.order.roundN(i + 1)}</button>
        ))}
      </div>
      {active !== 'all' && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span className="muted small">{t.order.roundHead(roundIdx + 1, timeLabel(rounds[roundIdx]!.at))} · {t.order.historyTotal(totalCount(lines), formatMoney(sum, currency))}</span>
          <button type="button" className="btn btn--quiet" onClick={() => setConfirmAt(rounds[roundIdx]!.at)} style={{ minHeight: 32, padding: '0 6px' }}>{t.order.removeRound}</button>
        </div>
      )}
      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {lines.map(({ scanId, photo, item, qty, lang }) => (
          <li key={`${scanId}/${item.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.tr}</div>
              <div className={`${lang.src === 'ja' ? 'jp ' : ''}muted`} style={{ fontSize: 12, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                {photos > 1 && <span className="dot" style={{ flexShrink: 0, fontSize: 10, padding: '0 4px', lineHeight: '16px', background: 'var(--ink)', color: 'var(--paper)' }}>{t.order.photoN(photo)}</span>}
              </div>
            </div>
            <span className="dot" style={{ fontSize: 14 }}>×{qty}</span>
            <button type="button" className="btn btn--icon" aria-label={t.order.addAgain(item.tr)} onClick={() => onAddAgain(scanId, item.id)} style={{ width: 36, minWidth: 36, height: 36, minHeight: 36, fontSize: 16 }}>+</button>
          </li>
        ))}
      </ul>
      {confirmAt !== null && confirmIdx >= 0 && (
        <ConfirmDialog title={t.order.removeRoundTitle(confirmIdx + 1)} body={t.order.removeRoundBody} confirmLabel={t.order.removeRoundConfirm}
          onCancel={() => setConfirmAt(null)} onConfirm={() => { onRemoveRound(confirmAt); setConfirmAt(null); setView('all'); }} />
      )}
    </section>
  );
};
