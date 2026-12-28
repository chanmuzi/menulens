import { useEffect, useRef, useState } from 'react';
import { savePhotos } from '../lib/savePhoto';
import type { ImageMode, MenuItem, Rate, Scan } from '../types';
import { TopBar } from '../components/TopBar';
import { Segmented } from '../components/Segmented';
import { OverlayView } from './OverlayView';
import { CardsView } from './CardsView';
import { ItemSheet } from './ItemSheet';
import { formatRateLine } from '../lib/money';
import { loadGuestOrder, saveGuestOrder } from '../lib/shareStore';
import { batchLines, canOrderScan, clearedBatchOrder, loadBatchOrder, saveBatchOrder, type BatchOrder, withBatchQty } from '../lib/order';
import { combinedOrder, loadRounds, saveRounds, withoutRound, withRound, type Round } from '../lib/orderHistory';
import { OrderBar } from '../components/OrderBar';
import { OrderSheet } from './OrderSheet';
import { DotGlyph } from '../components/DotGlyph';
import { BatchStrip } from '../components/BatchStrip';
import { ChatFab, FAB_SIZE, fabBottom } from '../components/ChatFab';
import { TO_TOP_SPACE, ToTopFab } from '../components/ToTopFab';
import { ChatPopup } from './ChatPopup';
import { chatTitle, kindLabel } from '../lib/kind';
import { peersOrder, sumOrders, togetherOf } from '../lib/share';
import { useShare, type GuestShare } from '../lib/useShare';
import { ShareBanner } from '../components/ShareBanner';
import { ShareSheet } from './ShareSheet';
import { useT } from '../i18n';

/** 보기 방식. App 이 들고 있어 읽는 중 사진(처리 중 화면)을 거쳐 돌아와도 유지된다 */
export type ResultView = 'overlay' | 'cards';
type Props = { readonly scan: Scan; readonly batch: readonly Scan[]; readonly view: ResultView; readonly onView: (v: ResultView) => void; /** 오버레이의 번역 표시(배지·덮개) 켜짐 */ readonly showMarks: boolean; readonly onShowMarks: (on: boolean) => void; /** 기록 이름(고친 이름 또는 자동 제목). 누르면 onRename */ readonly title: string; readonly onRename: () => void; readonly onSwitch: (id: string) => void; readonly onAdd: ((files: readonly File[]) => void) | undefined; readonly rate: Rate | null; readonly mode: ImageMode; readonly onMode: (m: ImageMode) => void; /** ◀: 들어온 목록으로(홈 또는 전체 보기) */ readonly onBack: () => void; /** ◀ 의 이름(「홈으로」·「목록으로」) */ readonly backLabel: string; /** 묶음 순서대로의 원본 파일(없으면 null → 화면용 사진으로 저장) */ readonly originalFiles: readonly (File | null)[]; /** 친구로 연 공유(링크·QR). 있으면 보기 전용 틀: 뒤로·이름 고치기·사진 저장·사진 추가·챗·주문했어요가 없다 */ readonly guest?: GuestShare };

export const ResultScreen = ({ scan, batch, view, onView, showMarks, onShowMarks, title, onRename, onSwitch, onAdd, rate, mode, onMode, onBack, backLabel, originalFiles, guest }: Props) => {
  const t = useT();
  const isMenu = scan.kind === 'menu';
  // 안내문·기타는 카드가 의미 없으니 오버레이만 보여준다(view 는 App 상태)
  // 선택한 항목은 어느 사진 것인지 함께 든다(항목 id 가 사진마다 겹친다). 지금 보는 사진의 것만 화면에 쓴다
  const [selected, setSelected] = useState<{ readonly scanId: string; readonly item: MenuItem } | null>(null);
  const selectedItem = selected && selected.scanId === scan.id ? selected.item : null;
  // 마지막으로 누른 항목(시트를 닫아도 남는다). 같이 보는 사람에게 「보고 있는 메뉴」로 간다
  const [looked, setLooked] = useState<{ readonly scanId: string; readonly itemId: string } | null>(null);
  const select = (item: MenuItem) => { setSelected({ scanId: scan.id, item }); setLooked({ scanId: scan.id, itemId: item.id }); };
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  // 주문 수량: 묶음 전체(사진 id → 항목 id → 수량). 1번 사진에서 담은 것과 2번 사진에서 담은 것이 한 주문서가 된다. 저장은 사진별 키 그대로
  // 친구 화면은 공유 id 아래 따로 둔다(사진 id 가 보낸 사람 기록과 같아 같은 브라우저에서 열면 겹친다). 주문한 것은 읽지도 쓰지도 않는다
  const [order, setOrder] = useState<BatchOrder>(() => (guest ? loadGuestOrder(guest.id) : loadBatchOrder(batch.map((s) => s.id))));
  const [orderOpen, setOrderOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // 주문한 것(차수별). 「주문했어요」가 지금 담은 것을 한 차수로 남기고 주문서를 비운다. 저장은 사진별 키(orderHistory.ts)
  const [rounds, setRounds] = useState<readonly Round[]>(() => (guest ? [] : loadRounds(batch.map((s) => s.id))));
  // 주문서 바의 실제 높이(px). 말풍선 버튼과 아래 여백이 이 값 위에 앉는다(상수로 가정하면 글꼴 행간 차이로 겹친다)
  const [barHeight, setBarHeight] = useState(0);
  // 안내문 문단 선택: 덮개나 번역문 줄을 누르면 선택, 같은 것을 다시 누르면 해제(원문·번역은 사진 아래 정리 영역에 있어 시트를 띄우지 않는다)
  const [selectedNote, setSelectedNote] = useState<number | null>(null);
  const toggleNote = (i: number) => setSelectedNote((cur) => (cur === i ? null : i));
  // 오버레이의 번역 표시 토글(App 상태). 사진 안에 두면 사진을 가리고, 사진 위 전용 줄은 여백만 만들어 제목 줄 오른쪽에 둔다
  // 챗 팝업. 열려 있는 항목(카드 상세)이 있으면 맥락으로 붙고, 팝업을 닫은 뒤 온 답은 버튼 배지로 센다
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMounted, setChatMounted] = useState(false);
  // 답은 질문을 보낸 시점의 클로저에서 돌아오므로 열림 여부는 ref 로 본다
  const chatOpenRef = useRef(false);
  const fabRef = useRef<HTMLButtonElement>(null);
  // 버튼은 팝업이 열린 동안 숨겨져 있어 닫은 뒤 다시 그려진 다음에 포커스를 돌려준다
  const closeChat = () => { setChatOpen(false); requestAnimationFrame(() => fabRef.current?.focus()); };
  chatOpenRef.current = chatOpen;
  const [chatFocus, setChatFocus] = useState<MenuItem | null>(null);
  const [unread, setUnread] = useState(0);
  // 화면은 묶음 단위로 살아 있고(App 의 key), 사진을 바꾸면 사진에 딸린 선택만 닫는다. 보기 방식·표시 토글·주문서·챗(묶음에 하나)은 사진 사이에 유지.
  // 사진별 state 를 ResultScreen 에 추가하면 여기에도 넣는다(항목 id 가 사진마다 겹쳐 빠뜨리면 다른 사진의 항목이 선택된 채 보인다). 하위 뷰의 내부 상태(확대·필터·탭)는 key={scan.id} 로 초기화한다.
  // 참조 칩으로 다른 사진의 항목을 열 때는 사진을 바꾸면서 그 사진의 선택을 함께 넣으므로 지우지 않는다
  useEffect(() => { setSelectedNote(null); setSelected((s) => (s && s.scanId === scan.id ? s : null)); setChatFocus(null); setChatOpen(false); }, [scan.id]);
  const openChat = () => { setChatFocus(selectedItem); setSelected(null); setUnread(0); setChatMounted(true); setChatOpen(true); };
  /** 챗 참조 칩: 다른 사진의 항목이면 그 사진으로 바꾸고 상세를 연다 */
  const jumpTo = (scanId: string, item: MenuItem) => { setChatOpen(false); if (scanId !== scan.id) onSwitch(scanId); setSelected({ scanId, item }); setLooked({ scanId, itemId: item.id }); };
  const overlayShown = view === 'overlay' || !isMenu;
  const guestId = guest?.id;
  useEffect(() => { if (guestId) saveGuestOrder(guestId, order); else saveBatchOrder(order); }, [order, guestId]);
  // 주문한 것은 바뀔 때만 저장한다(묶음은 읽는 중에 항목마다 새 배열이라 의존성에 넣으면 그때마다 다시 쓴다. 새로 붙은 사진은 차수가 없어 쓸 것이 없다)
  useEffect(() => { if (!guestId) saveRounds(batch.map((s) => s.id), rounds); }, [rounds]);
  /** 어느 사진의 어느 항목 수량. 카드·상세 시트는 지금 사진, 주문서 시트는 줄마다 자기 사진 */
  const setQtyOf = (scanId: string, id: string, qty: number) => setOrder((o) => withBatchQty(o, scanId, id, qty));
  const setQty = (id: string, qty: number) => setQtyOf(scan.id, id, qty);
  const currentOrder = order[scan.id] ?? {};
  // 같이 보기: 내 수량(order)은 그대로 두고, 친구들이 담은 것을 더해 한 주문서로 본다. 공유가 끝나면 친구 몫을 내 수량으로 옮긴다
  const share = useShare({
    guest, batch, title, order,
    view: { scanId: scan.id, itemId: looked?.scanId === scan.id ? looked.itemId : null },
    onAbsorb: (theirs) => setOrder((o) => sumOrders([o, theirs])),
    onReset: () => setOrder(clearedBatchOrder),
  });
  const theirs = share.live ? peersOrder(share.peers) : null;
  const merged = theirs ? sumOrders([order, theirs]) : order;
  const together = share.live ? togetherOf(share.peers, order, scan.id) : undefined;
  const lines = batchLines(batch, merged);
  const eaten = combinedOrder(rounds);
  const historyLines = batchLines(batch, eaten);
  // 주문했어요·비우기는 친구가 담은 것까지 함께 넘기고 비운다(차수를 올리면 친구 화면의 수량도 비워진다)
  const markOrdered = () => { const at = Date.now(); setRounds((r) => withRound(r, merged, at)); setOrder(clearedBatchOrder); share.nextRound(); };
  const clearCart = () => { setOrder(clearedBatchOrder); share.nextRound(); if (rounds.length === 0) setOrderOpen(false); };
  const addAgain = (scanId: string, itemId: string) => setOrder((o) => withBatchQty(o, scanId, itemId, (o[scanId]?.[itemId] ?? 0) + 1));
  const hasMenu = batch.some((s) => s.kind === 'menu');
  /** 주문 UI 를 보일지(order.ts 의 주문서 기준과 같다: 메뉴판이고 묶음의 첫 메뉴판과 원문 언어가 같을 때) */
  const canOrder = canOrderScan(scan, batch);
  const streaming = scan.status === 'streaming' || scan.status === 'reading';
  const detailing = scan.status === 'detailing';
  const counts: Record<string, number> = {};
  for (const it of scan.items) counts[it.category] = (counts[it.category] ?? 0) + 1;
  const summary = Object.entries(counts).map(([k, n]) => `${t.data.category[k as MenuItem['category']] ?? k} ${n}`).join(' · ');

  return (
    <div className="app">
      <TopBar onBack={guest ? undefined : onBack} backLabel={backLabel} center={
        isMenu ? (
          <Segmented shadow label={t.result.viewLabel} value={view} onChange={onView} options={[{ value: 'overlay', label: t.result.viewOverlay }, { value: 'cards', label: t.result.viewCards }]} />
        ) : (
          <div className="dot" style={{ fontSize: 16 }}>{kindLabel(scan.kind)}</div>
        )
      } right={guest ? undefined :
        <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" className="btn btn--icon" aria-label={t.share.open} title={t.share.open} aria-pressed={share.live} onClick={() => setShareOpen(true)} style={share.live ? { background: 'var(--ink)', color: 'var(--paper)' } : undefined}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" shapeRendering="crispEdges" aria-hidden="true"><path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h2v2h-2zM15 15h2v2h-2z" /></svg>
        </button>
        <button type="button" className="btn btn--icon" aria-label={t.result.savePhotosAria(batch.length)} title={t.result.savePhotoTitle} onClick={() => {
          // 묶음이면 전부 한 번에 공유 시트로
          void savePhotos(batch.map((s, i) => ({ file: originalFiles[i] ?? null, dataUrl: s.imageDataUrl }))).then((r) => {
            setSaveMsg(r.kind === 'shared' ? t.result.saveShared(r.count)
              : r.kind === 'opened' ? t.result.saveOpened(r.total)
              : r.kind === 'unsupported' ? t.result.saveUnsupported : null);
            setTimeout(() => setSaveMsg(null), 4000);
          });
        }}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" shapeRendering="crispEdges" aria-hidden="true"><path d="M10 3v10M6 9l4 4 4-4M4 15v2h12v-2" /></svg>
        </button>
        </div>
      } />
      {share.live && share.expiresAt !== null && <ShareBanner expiresAt={share.expiresAt} peers={share.peers} scanId={scan.id} scanIds={batch.map((s) => s.id)} onOpen={guest ? undefined : () => setShareOpen(true)} />}
      {guest && <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>{t.share.guest.hint}</p>}
      {saveMsg && <div role="status" className="frame frame--flat" style={{ padding: '8px 12px', fontSize: 12 }}>{saveMsg}</div>}
      <BatchStrip scans={batch} currentId={scan.id} onSwitch={onSwitch} onAdd={onAdd} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          {/* 기록 이름: 목록과 같은 이름을 보이고, 누르면 이름 고치기 */}
          {guest
            ? <div style={{ fontSize: 20, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
            : <button type="button" onClick={onRename} aria-label={t.result.renameAria(title)} style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit', textAlign: 'left' }}>
            <span style={{ fontSize: 20, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{title}</span>
            <DotGlyph name="pencil" />
          </button>}
          {/* 안내문·기타는 「N줄 번역 · 일본어만」 같은 부제를 두지 않는다(불필요하다는 피드백) */}
          {(isMenu || streaming || detailing) && <div className="muted small">
            {isMenu && <>{t.result.itemCount(scan.items.length)}{summary && ` · ${summary}`}{formatRateLine(rate, scan.currency) && ` · ${formatRateLine(rate, scan.currency)}`}</>}
            {streaming && <span className="blink">{isMenu ? ' ' : ''}▌</span>}
            {detailing && <span>{isMenu ? ` · ${t.result.writingDesc}` : t.result.writingNotice}<span className="blink">▌</span></span>}
          </div>}
        </div>
        {/* 글이 하나도 없는 사진(해설만)은 끌 표시가 없다 */}
        {overlayShown && (scan.items.length > 0 || scan.notes.length > 0) && (
          <div className="seg" style={{ flexShrink: 0 }}>
            <button type="button" className="seg__btn seg__btn--small" aria-pressed={showMarks} onClick={() => onShowMarks(!showMarks)}>{showMarks ? t.result.marksOff : t.result.marksOn}</button>
          </div>
        )}
      </div>

      {/* 폴백으로 읽었으면 그 사실을 알린다(결과가 빈약한 이유를 사용자가 알 수 있게, 2026-12-16 OCR 키 무효 사례) */}
      {scan.readVia && scan.readVia !== 'ocr' && (
        <p role="status" className="small" style={{ margin: 0, padding: '6px 10px', border: '2px dashed var(--muted)', color: 'var(--muted)', lineHeight: 1.5 }}>{t.result.readVia[scan.readVia]}</p>
      )}
      {overlayShown
        ? <OverlayView key={scan.id} scan={scan} selectedId={selectedItem?.id ?? null} onSelect={select} selectedNote={selectedNote} onNote={toggleNote} rate={rate} showMarks={showMarks} together={together} />
        : <CardsView key={scan.id} scan={scan} rate={rate} mode={mode} onMode={onMode} onSelect={select} order={currentOrder} eaten={canOrder ? (eaten[scan.id] ?? {}) : {}} onQty={canOrder ? setQty : undefined} together={together} />}

      {/* 아래 여백: 주문서 바(실측) + 말풍선 버튼 + 맨 위로 버튼 자리. 마지막 카드의 스테퍼가 버튼에 가려지지 않게 */}
      <div aria-hidden="true" style={{ height: fabBottom(barHeight) + FAB_SIZE + TO_TOP_SPACE + 16 }} />
      {hasMenu && <OrderBar lines={lines} history={historyLines} rate={rate} onOpen={() => setOrderOpen(true)} onHeight={setBarHeight} withFriend={theirs !== null && Object.keys(theirs).length > 0} />}
      {orderOpen && <OrderSheet lines={lines} rate={rate} batch={batch} rounds={rounds} onQty={setQtyOf} onClear={clearCart} onOrdered={markOrdered} mine={share.live ? order : undefined} guest={share.isGuest} onAddAgain={addAgain} onRemoveRound={(at) => setRounds((r) => withoutRound(r, at))} onClose={() => setOrderOpen(false)} />}
      {/* 맨 위로: 말풍선과 같이 시트·챗이 열리면 숨긴다 */}
      {shareOpen && !guest && <ShareSheet share={share} title={title} onClose={() => setShareOpen(false)} />}
      {!orderOpen && !shareOpen && !selectedItem && !chatOpen && <ToTopFab barHeight={barHeight} />}
      {/* 친구 화면에는 챗이 없다(LLM 호출은 초대 코드가 있는 보낸 사람만) */}
      {!guest && !orderOpen && !shareOpen && !selectedItem && !chatOpen && <ChatFab title={chatTitle(scan.kind)} buttonRef={fabRef} unread={unread} barHeight={barHeight} onClick={openChat} />}
      {chatMounted && <ChatPopup batch={batch} scan={scan} open={chatOpen} focus={chatFocus} onClearFocus={() => setChatFocus(null)} onOpenItem={jumpTo} onClose={closeChat} onAnswered={() => { if (!chatOpenRef.current) setUnread((n) => n + 1); }} />}
      {selectedItem && <ItemSheet item={selectedItem} rate={rate} currency={scan.currency} lang={scan.lang} mode={mode} onClose={() => setSelected(null)} qty={isMenu && canOrder ? (currentOrder[selectedItem.id] ?? 0) : null} onQty={(q) => setQty(selectedItem.id, q)} pending={scan.status !== 'done' && scan.status !== 'error'} onAsk={guest ? undefined : openChat} friendQty={together?.theirs[selectedItem.id] ?? 0} />}
    </div>
  );
};
