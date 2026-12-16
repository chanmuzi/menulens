/**
 * AI 도우미 시트: 대화 중 상대에게 묻기 애매한 걸 따로 묻는다(상대에게는 보이지 않음). 지금까지의 대화를 맥락으로 보낸다.
 * 제목 줄 오른쪽 「번역」을 켜면 묻는 말을 설명 없이 그대로 옮긴다(내 언어 → 상대 언어 + 발음, 상대 언어 → 내 언어). 2026-12-16 사용자 결정.
 * 답 끝 「말해 볼 문장」과 번역 결과(상대 언어)는 카드로 떼어 [크게 보여주기] [대화에 넣기]. 입력 줄은 마이크(내 언어 음성 인식)·글·전송.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { HelperMsg, TalkLang, TalkTurn } from '../types';
import { askHelper, sayTranslate } from '../lib/talkApi';
import { contextTurns, splitSay } from '../lib/talk';
import { endLabel, useVoiceInput } from '../lib/useVoiceInput';
import { DotGlyph } from '../components/DotGlyph';
import { useT } from '../i18n';
import { useBackLayer } from '../lib/backNav';

type Props = {
  readonly turns: readonly TalkTurn[];
  readonly lang: TalkLang;
  readonly msgs: readonly HelperMsg[];
  readonly onMsgs: (msgs: readonly HelperMsg[]) => void;
  /** 상대 언어 문장을 내 말풍선으로 대화에 넣는다 */
  readonly onSay: (text: string, pron: string) => void;
  /** 상대 언어 문장을 크게 보여준다(시트 위에 겹쳐 뜬다) */
  readonly onShow: (text: string, kana: string, pron: string) => void;
  /** 「번역」 켬(기기 전역) */
  readonly tr: boolean;
  readonly onTr: (on: boolean) => void;
  /** 음성 인식 자동 완료 시간(ms, 0 = 직접) */
  readonly endMs: number;
  readonly onClose: () => void;
};

const bubble = (mine: boolean) => ({
  alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '92%', padding: '8px 10px', fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap' as const, overflowWrap: 'anywhere' as const,
  background: mine ? 'var(--ink)' : 'var(--paper)', color: mine ? 'var(--paper)' : 'var(--ink)', border: '2px solid var(--ink)', boxShadow: mine ? 'none' : '2px 2px 0 var(--ink)',
});

export const TalkHelper = ({ turns, lang, msgs, onMsgs, onSay, onShow, tr, onTr, endMs, onClose }: Props) => {
  const t = useT();
  // 시스템 뒤로 가기(안드로이드 뒤로 버튼, Safari 스와이프)와 Escape 는 화면을 옮기기 전에 이것부터 닫는다
  useBackLayer(true, onClose);
  const [draft, setDraft] = useState('');
  const [live, setLive] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const ac = useRef<AbortController | null>(null);
  /** 보낸 뒤 답이 올 때까지 msgs 가 바뀌어도 최신 목록에 덧붙이게 */
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;

  useEffect(() => () => ac.current?.abort(), []);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || live !== null) return;
    setError(null);
    setDraft('');
    const before = msgsRef.current;
    const asked = [...before, { role: 'me' as const, text: question, at: Date.now() }];
    onMsgs(asked);
    ac.current?.abort();
    const ctrl = new AbortController();
    ac.current = ctrl;
    setLive('');
    try {
      if (tr) {
        const r = await sayTranslate(question, contextTurns(turns, lang), lang, ctrl.signal);
        onMsgs([...asked, { role: 'bot', text: r.text, at: Date.now(), tr: { to: r.to, kana: r.kana, pron: r.pron } }]);
      } else {
        const text = await askHelper(question, contextTurns(turns, lang), before.map((m) => ({ role: m.role, text: m.text })), lang, setLive, ctrl.signal);
        onMsgs([...asked, { role: 'bot', text, at: Date.now() }]);
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (ac.current === ctrl) setLive(null);
    }
  };
  const voice = useVoiceInput({ lang: lang.me, endMs, onText: (text) => void ask(text), onNotice: setError });
  const listening = voice.state === 'rec';
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [msgs, live, voice.state]);

  // 보내면 키보드를 내려 답을 가리지 않게 한다(결과 화면 챗과 같다)
  const submit = (e: FormEvent) => { e.preventDefault(); inputRef.current?.blur(); void ask(draft); };
  const sayButtons = (text: string, kana: string, pron: string) => (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 4 }}>
      <button type="button" className="btn" onClick={() => onShow(text, kana, pron)} style={{ minHeight: 36, padding: '0 12px', fontSize: 13 }}>{t.talk.showBig}</button>
      <button type="button" className="btn btn--primary" onClick={() => onSay(text, pron)} style={{ minHeight: 36, padding: '0 12px', fontSize: 13 }}>{t.talk.sayInsert}</button>
    </div>
  );
  const themText = (text: string, size: number) => (
    <span lang={lang.them} className={lang.them === 'ja' ? 'jp' : undefined} style={{ fontSize: size, lineHeight: 1.45, fontWeight: lang.them === 'ja' ? undefined : 700, overflowWrap: 'anywhere' }}>{text}</span>
  );
  const card = { alignSelf: 'flex-start', width: '92%', boxSizing: 'border-box', border: '2px solid var(--vermilion)', background: 'var(--paper-2)', padding: 10, display: 'flex', flexDirection: 'column', gap: 4 } as const;
  const busy = live !== null || voice.state === 'hearing';

  return (
    <div role="dialog" aria-modal="true" aria-label={t.talk.helperTitle} style={{ position: 'fixed', inset: 0, zIndex: 35, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(42,33,27,.35)', border: 0, cursor: 'pointer' }} />
      <div style={{ position: 'relative', width: '100%', maxWidth: 480, height: '76dvh', background: 'var(--paper-2)', borderTop: '3px solid var(--ink)', display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px calc(12px + var(--safe-bottom))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <DotGlyph name="robot" size={16} />
          <span className="dot" style={{ fontSize: 15 }}>{t.talk.helperTitle}</span>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={() => onTr(!tr)} aria-pressed={tr} aria-label={t.talk.trAria}
            style={{ minHeight: 34, padding: '0 10px', border: '2px solid var(--ink)', cursor: 'pointer', font: 'inherit', fontSize: 13, fontWeight: 600, background: tr ? 'var(--ink)' : 'var(--paper-2)', color: tr ? 'var(--paper)' : 'var(--ink)' }}>
            {tr ? `✓ ${t.talk.trToggle}` : t.talk.trToggle}
          </button>
          <button type="button" className="btn btn--quiet" onClick={onClose} aria-label={t.common.close} style={{ minHeight: 36, minWidth: 36, padding: '0 8px', fontSize: 16, color: 'var(--ink)' }}>✕</button>
        </div>
        <div className="sr-only" role="status">{msgs.length > 0 && msgs[msgs.length - 1]!.role === 'bot' ? msgs[msgs.length - 1]!.text : ''}</div>
        <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {msgs.length === 0 && live === null && (
            <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>{t.talk.helperIntro}</p>
          )}
          {msgs.map((m, i) => {
            const key = `${m.at}-${i}`;
            if (m.role === 'me') return <div key={key} style={bubble(true)}>{m.text}</div>;
            // 번역 결과: 상대 언어면 발음과 버튼, 내 언어면 글만
            if (m.tr) {
              return m.tr.to === lang.them
                ? <div key={key} style={card}>{themText(m.text, 22)}{m.tr.pron && <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--vermilion-dark)' }}>{m.tr.pron}</span>}{sayButtons(m.text, m.tr.kana, m.tr.pron)}</div>
                : <div key={key} lang={m.tr.to} style={{ ...card, borderColor: 'var(--ink)', fontSize: 18, lineHeight: 1.45, fontWeight: 700, fontFamily: m.tr.to === 'ja' ? 'var(--font-jp)' : undefined }}>{m.text}</div>;
            }
            const { body, say } = splitSay(m.text);
            return (
              <div key={key} style={{ alignSelf: 'flex-start', maxWidth: '92%', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ ...bubble(false), maxWidth: '100%' }}>{body}</div>
                {say && (
                  <div style={{ ...card, width: 'auto', alignSelf: 'stretch' }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--vermilion)' }}>{t.talk.sayLabel}</span>
                    {themText(say.text, 18)}
                    {say.pron && <span style={{ fontSize: 12, color: 'var(--vermilion-dark)' }}>{say.pron}</span>}
                    {sayButtons(say.text, '', say.pron)}
                  </div>
                )}
              </div>
            );
          })}
          {voice.state === 'hearing' && (
            <div style={{ alignSelf: 'flex-end', padding: '8px 12px', border: '2px dashed var(--vermilion)', fontSize: 14, color: 'var(--body)' }}>{t.talk.mic[lang.me].hearing}<span className="blink">▌</span></div>
          )}
          {live !== null && (tr
            ? <div style={bubble(false)}><span style={{ opacity: .7 }}>{t.talk.translatingNow}</span><span className="blink">▌</span></div>
            : <div style={bubble(false)}>{splitSay(live).body || <span style={{ opacity: .7 }}>{t.talk.thinking}</span>}<span className="blink">▌</span></div>)}
          {error && <div role="alert" style={{ fontSize: 12, color: 'var(--vermilion)' }}>{error}</div>}
        </div>
        {listening && (
          <div role="status" style={{ fontSize: 12, fontWeight: 600, color: 'var(--vermilion)' }}>
            <span className="blink" aria-hidden="true">● </span>{t.talk.mic[lang.me].status} · {voice.recEndMs === 0 ? t.talk.endTail.manual : t.talk.endTail.auto(endLabel(t.talk, voice.recEndMs))}
          </div>
        )}
        <form onSubmit={submit} style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn" onClick={() => void voice.toggle()} disabled={voice.state === 'opening' || (!listening && busy)} aria-pressed={listening} aria-label={listening ? t.talk.helperMicStop : t.talk.helperMic}
            style={{ position: 'relative', overflow: 'hidden', width: 48, minHeight: 44, padding: 0, boxShadow: 'none', background: listening ? 'var(--paper-2)' : 'var(--vermilion)', color: listening ? 'var(--vermilion)' : 'var(--paper-2)', border: listening ? '3px solid var(--vermilion)' : '2px solid var(--ink)' }}>
            {listening ? <span className="blink" aria-hidden="true">●</span> : <DotGlyph name="mic" size={20} />}
            {listening && <span aria-hidden="true" style={{ position: 'absolute', left: 0, bottom: 0, height: 4, width: `${Math.max(10, voice.level * 100)}%`, background: 'var(--vermilion)' }} />}
          </button>
          <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tr ? t.talk.trPlaceholder : t.talk.helperPlaceholder} aria-label={t.talk.helperAsk} enterKeyHint="send"
            style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 10px', border: '2px solid var(--ink)', background: 'var(--paper)', fontSize: 16, fontFamily: 'inherit' }} />
          <button type="submit" className="btn btn--primary" disabled={!draft.trim() || busy || listening} aria-label={t.talk.send} style={{ minHeight: 44, padding: '0 14px' }}>▶</button>
        </form>
      </div>
    </div>
  );
};
