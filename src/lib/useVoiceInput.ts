/**
 * 말해서 묻기(AI 도우미·메뉴판 챗): 누르면 녹음, 말이 끝나면(음성 인식 자동 완료 시간, 0 이면 다시 눌러야) 받아 적어 onText 로 넘긴다.
 * 대화 화면의 말하기와 같은 녹음기(recorder)·음성 인식(/api/stt)·안내 문구를 쓴다. 화면을 떠나면 녹음·요청을 버린다.
 */
import { useEffect, useRef, useState } from 'react';
import { canRecord, startRecording, type RecorderHandle } from './recorder';
import { SttUnavailableError, transcribe } from './talkApi';
import { dict, type Dict } from '../i18n';

type TalkDict = Dict['talk'];
/** 다시 될 때까지 남은 시간 → 「40초」「12분」「2시간」 */
const waitLabel = (t: TalkDict, s: number): string => (s < 60 ? t.wait.seconds(s) : s < 3600 ? t.wait.minutes(Math.ceil(s / 60)) : t.wait.hours(Math.ceil(s / 3600)));
/** 음성 인식을 쓸 수 없을 때의 안내(한도면 다시 될 시간) */
export const sttNotice = (t: TalkDict, retryAfter: number | null): string =>
  retryAfter !== null ? t.sttLimited(waitLabel(t, retryAfter)) : t.sttUnavailable;
/** 자동 완료 시간 → 「1.3초」. 0(직접)이면 「직접」 */
export const endLabel = (t: TalkDict, ms: number): string => (ms === 0 ? t.endManual : t.wait.seconds(ms / 1000));

/** idle → opening(마이크 여는 중) → rec(녹음 중) → hearing(받아 적는 중) → idle */
export type VoiceState = 'idle' | 'opening' | 'rec' | 'hearing';

type Options = {
  /** 받아 적을 언어(내 언어) */
  readonly lang: 'ko' | 'ja';
  /** 음성 인식 자동 완료 시간(ms, 0 = 직접). 녹음을 시작할 때의 값을 쓴다 */
  readonly endMs: number;
  readonly onText: (text: string) => void;
  /** 안내(오류) 한 줄. null 이면 지운다 */
  readonly onNotice: (notice: string | null) => void;
};

export const useVoiceInput = ({ lang, endMs, onText, onNotice }: Options) => {
  const [state, setState] = useState<VoiceState>('idle');
  /** 소리 크기 0~1(5단계) */
  const [level, setLevel] = useState(0);
  /** 지금 녹음의 자동 완료 시간(녹음 중에 설정이 바뀌어도 안내가 실제 동작과 같게) */
  const [recEndMs, setRecEndMs] = useState(endMs);
  const handle = useRef<RecorderHandle | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  /** 마이크가 열리는 중에 cancel 되면 열린 뒤 바로 버린다 */
  const dropped = useRef(false);
  const cb = useRef({ onText, onNotice });
  cb.current = { onText, onNotice };

  useEffect(() => {
    alive.current = true; // StrictMode 의 마운트 → 정리 → 마운트에서도 살아 있게
    return () => { alive.current = false; handle.current?.cancel(); ctrl.current?.abort(); };
  }, []);

  /** 누름: 쉬고 있으면 녹음 시작, 녹음 중이면 끝내고 보낸다 */
  const toggle = async (): Promise<void> => {
    if (handle.current) { handle.current.stop(); return; }
    if (busy.current) return;
    const t = dict().talk;
    cb.current.onNotice(null);
    if (!canRecord()) { cb.current.onNotice(t.noRecorder); return; }
    busy.current = true;
    dropped.current = false;
    setState('opening');
    try {
      let started: Awaited<ReturnType<typeof startRecording>>;
      try {
        started = await startRecording((l) => setLevel(Math.round(l * 5) / 5), endMs);
      } catch { cb.current.onNotice(t.micDenied); return; }
      if (!alive.current || dropped.current) { started.handle.cancel(); return; }
      handle.current = started.handle;
      setRecEndMs(endMs);
      setState('rec');
      const r = await started.done;
      handle.current = null;
      if (!r || !alive.current) return;
      if (!r.heard) { cb.current.onNotice(t.nothingHeard); return; }
      setState('hearing');
      const c = new AbortController();
      ctrl.current = c;
      try {
        const text = await transcribe(r.blob, lang, c.signal);
        if (c.signal.aborted || !alive.current) return;
        if (!text) { cb.current.onNotice(t.notUnderstood); return; }
        cb.current.onText(text);
      } catch (e) {
        if (c.signal.aborted) return;
        cb.current.onNotice(e instanceof SttUnavailableError ? sttNotice(t, e.retryAfter) : t.sttFailed(e instanceof Error ? e.message : String(e)));
      }
    } finally {
      busy.current = false;
      if (alive.current) { setState('idle'); setLevel(0); }
    }
  };

  /** 녹음·받아 적기를 버린다(시트를 숨길 때) */
  const cancel = (): void => { dropped.current = true; handle.current?.cancel(); ctrl.current?.abort(); };

  return { state, level, recEndMs, toggle, cancel };
};
