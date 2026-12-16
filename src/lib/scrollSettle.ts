/**
 * 창 스크롤이 멈춘 뒤에 할 일. 부드러운 스크롤(scrollTo smooth)이 도는 동안 깜빡임을 시작하면 움직이는 줄 위에서 끝나 보이지 않는다(2026-12-16).
 * scrollend 를 지원하면 그것을, 아니면 프레임마다 scrollY 를 보고 몇 프레임 그대로면 멈춘 것으로 본다(iOS Safari 는 scrollend 가 없을 수 있다).
 * 스크롤이 시작되지도 않으면(이미 그 자리) 잠깐 뒤 부르고, 어떤 경우든 상한 시간에는 부른다. 돌려준 함수로 취소한다.
 */

/** 이만큼 연달아 scrollY 가 그대로면 멈춘 것으로 본다 */
const STILL_FRAMES = 4;
/** 스크롤이 시작되지 않은 채 이만큼 지나면 움직일 게 없던 것으로 본다 */
const NO_START_MS = 250;
/** 어떤 경우든 이 안에는 부른다 */
const MAX_MS = 1500;

export const afterScrollSettles = (run: () => void): (() => void) => {
  let done = false;
  let raf = 0;
  const t0 = performance.now();
  let last = window.scrollY;
  let moved = false;
  let still = 0;
  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('scrollend', finish);
    run();
  };
  const tick = () => {
    const y = window.scrollY;
    if (y !== last) { moved = true; still = 0; last = y; } else still += 1;
    const elapsed = performance.now() - t0;
    if ((moved && still >= STILL_FRAMES) || (!moved && elapsed >= NO_START_MS) || elapsed >= MAX_MS) { finish(); return; }
    raf = requestAnimationFrame(tick);
  };
  window.addEventListener('scrollend', finish);
  raf = requestAnimationFrame(tick);
  return () => {
    done = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('scrollend', finish);
  };
};
