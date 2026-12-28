/** 같이 보기(공유)의 한도와 입력 검사. 저장소(Redis)를 모르는 순수 규칙만 둔다(검사: scripts/bench/share_test.ts) */

/** 공유 하나가 열려 있는 시간 */
export const SHARE_TTL_MS = 24 * 60 * 60 * 1000;
/** 기기 하나가 동시에 열어 둘 수 있는 공유 수 */
export const MAX_PER_DEVICE = 3;
/** 서버 전체에서 동시에 열려 있을 수 있는 공유 수. 차면 새 공유를 거절한다(남의 공유는 지우지 않는다) */
export const MAX_TOTAL = 20;
/** 공유 하나의 사진 수(묶음 상한 BATCH_MAX 와 같다) */
export const MAX_SCANS = 6;
/** 사진 한 장(JPEG)과 결과 한 건(JSON, UTF-8)의 바이트 상한. 앱은 사진을 200KB 를 목표로 줄여 보내고 서버는 여유를 두고 받는다 */
export const MAX_IMAGE_BYTES = 220 * 1024;
export const MAX_SCAN_BYTES = 300 * 1024;
/** 한 공유에 들어올 수 있는 사람 수(보낸 사람 포함) */
export const MAX_PEERS = 8;
/** 저장소 사용량이 이 값을 넘으면 새 공유·사진을 받지 않는다(Free 30MB, 설명·아이콘 캐시가 멈추지 않게 남겨 둔다) */
export const MEMORY_GUARD_BYTES = 24 * 1024 * 1024;

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
/** 공유 id·기기 id·참가자 id 에 쓰는 글자만 허용한다(Redis 키에 그대로 들어간다) */
export const isId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);
/** 사진(스캔) id 는 앱이 지은 것이라 길이가 제각각이다(옛 기록 포함). 글자 종류만 본다 */
export const isScanId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);

export type View = { readonly scanId: string; readonly itemId: string | null };
export type OrderMap = Readonly<Record<string, Readonly<Record<string, number>>>>;
export type LiveState = { readonly host: boolean; readonly view: View | null; readonly order: OrderMap; readonly round: number; readonly seen: number };

const MAX_ORDER_LINES = 200;
const MAX_QTY = 99;
const short = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

/** 보고 있는 곳: 사진 id 와 (있으면) 항목 id. 모양이 다르면 null */
export const cleanView = (raw: unknown): View | null => {
  if (typeof raw !== 'object' || raw === null) return null;
  const { scanId, itemId } = raw as { scanId?: unknown; itemId?: unknown };
  if (!short(scanId)) return null;
  return { scanId, itemId: short(itemId) ? itemId : null };
};

/** 담은 수량: 사진 id → 항목 id → 1~99 정수. 그 밖의 값은 버리고 줄 수는 200 까지만 받는다 */
export const cleanOrder = (raw: unknown): OrderMap => {
  if (typeof raw !== 'object' || raw === null) return {};
  let left = MAX_ORDER_LINES;
  const out: Record<string, Record<string, number>> = {};
  for (const [scanId, items] of Object.entries(raw as Record<string, unknown>)) {
    if (!short(scanId) || typeof items !== 'object' || items === null) continue;
    const kept: Record<string, number> = {};
    for (const [itemId, qty] of Object.entries(items as Record<string, unknown>)) {
      if (left <= 0) break;
      if (!short(itemId) || typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1) continue;
      kept[itemId] = Math.min(qty, MAX_QTY);
      left -= 1;
    }
    if (Object.keys(kept).length > 0) out[scanId] = kept;
  }
  return out;
};

/** JPEG 파일의 첫 바이트(FF D8)인가. 사진 자리에 다른 것을 올리지 못하게 한다 */
export const isJpeg = (bytes: Uint8Array): boolean => bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8;

export const cleanRound = (raw: unknown): number => (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 ? raw : 0);

/** 색인 항목(`기기|공유id`)으로 한도를 본다. 통과면 null */
export const limitError = (members: readonly string[], device: string): 'device_full' | 'server_full' | null => {
  if (members.filter((m) => m.startsWith(`${device}|`)).length >= MAX_PER_DEVICE) return 'device_full';
  if (members.length >= MAX_TOTAL) return 'server_full';
  return null;
};

/** 다른 사람에게 보여 줄 상태. 지난 차수(주문했어요·비우기 전)에 담은 수량은 빈 것으로 본다 */
export const visibleOrder = (state: LiveState, round: number): OrderMap => (state.round >= round ? state.order : {});
