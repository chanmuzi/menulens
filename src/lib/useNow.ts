import { useEffect, useState } from 'react';

/** 지금 시각(ms). 주기마다 다시 그려 남은 시간 같은 표시를 갱신한다 */
export const useNow = (everyMs: number): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(t);
  }, [everyMs]);
  return now;
};
