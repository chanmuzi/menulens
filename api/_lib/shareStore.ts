/**
 * 같이 보기(공유) 저장: Redis 에 24시간 만료로 둔다. 기록의 정본은 보낸 사람의 브라우저이고 여기는 친구에게 보여 줄 사본이다.
 * 키(접두사 menulens:share:v1:)
 *   <id>             공유 정보 JSON { owner, title, createdAt, expiresAt }. 만든 뒤에는 고쳐 쓰지 않는다
 *   <id>:ids         정렬 집합: 결과가 올라온 사진 id(올라온 순서)
 *   <id>:imgs        집합: 사진이 올라온 사진 id(장수 한도를 센다)
 *   <id>:round       차수(숫자). 보낸 사람이 주문했어요·비우기를 누르면 오른다
 *   <id>:scan:<사진> 결과 JSON(사진 제외)
 *   <id>:img:<사진>  사진 JPEG 바이트
 *   <id>:live        해시: 참가자 id → 상태 JSON(보고 있는 곳·담은 수량)
 *   gone:<id>        보낸 사람이 끝낸 표시(원래 만료 시각까지). 친구 화면이 「끝냈어요」와 「시간이 지났어요」를 구분한다
 *   index            정렬 집합: `기기|공유id` → 만료 시각. 한도(기기당·전체)를 센다
 * 사진 목록과 차수는 공유 정보와 따로 둔다: 올리기와 차수 올리기가 겹쳐도 서로의 값을 덮어쓰지 않고,
 * 끝난 공유의 정보가 늦게 도착한 쓰기로 되살아나지 않는다.
 */
import { commandOptions, type RedisClientType } from 'redis';
import { MAX_PEERS, MAX_SCANS, MEMORY_GUARD_BYTES, type LiveState } from './shareRules.js';

const P = 'menulens:share:v1:';
const INDEX = `${P}index`;
const metaKey = (id: string) => `${P}${id}`;
const scanKey = (id: string, scanId: string) => `${P}${id}:scan:${scanId}`;
const imgKey = (id: string, scanId: string) => `${P}${id}:img:${scanId}`;
const liveKey = (id: string) => `${P}${id}:live`;
const idsKey = (id: string) => `${P}${id}:ids`;
const imgsKey = (id: string) => `${P}${id}:imgs`;
const roundKey = (id: string) => `${P}${id}:round`;
const goneKey = (id: string) => `${P}gone:${id}`;

type ShareHead = { readonly owner: string; readonly title: string; readonly createdAt: number; readonly expiresAt: number };
export type ShareMeta = ShareHead & { readonly scanIds: readonly string[]; readonly round: number };

const parse = <T,>(raw: string | null | undefined): T | null => { if (!raw) return null; try { return JSON.parse(raw) as T; } catch { return null; } };

/** 만료된 색인 항목을 걷고 남은 항목(`기기|공유id`)을 돌려준다 */
export const activeMembers = async (c: RedisClientType, now: number): Promise<readonly string[]> => {
  await c.zRemRangeByScore(INDEX, 0, now);
  return c.zRange(INDEX, 0, -1);
};

/** 저장소가 한도 가까이 찼는가. 사용량을 못 읽으면 막지 않는다 */
export const storageFull = async (c: RedisClientType): Promise<boolean> => {
  try {
    const m = /^used_memory:(\d+)/m.exec(await c.info('memory'));
    return m ? Number(m[1]) > MEMORY_GUARD_BYTES : false;
  } catch { return false; }
};

export const createShare = async (c: RedisClientType, id: string, meta: ShareMeta): Promise<void> => {
  const head: ShareHead = { owner: meta.owner, title: meta.title, createdAt: meta.createdAt, expiresAt: meta.expiresAt };
  await c.set(metaKey(id), JSON.stringify(head), { PXAT: meta.expiresAt });
  await c.zAdd(INDEX, { score: meta.expiresAt, value: `${meta.owner}|${id}` });
};

export const loadMeta = async (c: RedisClientType, id: string): Promise<ShareMeta | null> => {
  const [raw, scanIds, round] = await Promise.all([c.get(metaKey(id)), c.zRange(idsKey(id), 0, -1), c.get(roundKey(id))]);
  const head = parse<ShareHead>(raw);
  return head ? { ...head, scanIds, round: Number(round) || 0 } : null;
};
/** 보낸 사람이 끝낸 공유인가 */
export const wasEnded = async (c: RedisClientType, id: string): Promise<boolean> => (await c.exists(goneKey(id))) === 1;

/** 사진 한 장을 올린다. 새 사진인데 장수 한도를 넘으면 false */
export const putImage = async (c: RedisClientType, id: string, scanId: string, bytes: Buffer, expiresAt: number): Promise<boolean> => {
  const key = imgsKey(id);
  if (!(await c.sIsMember(key, scanId)) && (await c.sCard(key)) >= MAX_SCANS) return false;
  await c.set(imgKey(id, scanId), bytes, { PXAT: expiresAt });
  await c.sAdd(key, scanId);
  await c.pExpireAt(key, expiresAt);
  return true;
};

export const getImage = (c: RedisClientType, id: string, scanId: string): Promise<Buffer | null> =>
  c.get(commandOptions({ returnBuffers: true }), imgKey(id, scanId));

/** 결과 한 건을 올리고 목록에 넣는다. 사진 수 한도를 넘으면 false */
export const putScan = async (c: RedisClientType, id: string, meta: ShareMeta, scanId: string, json: string): Promise<boolean> => {
  const known = meta.scanIds.includes(scanId);
  if (!known && meta.scanIds.length >= MAX_SCANS) return false;
  await c.set(scanKey(id, scanId), json, { PXAT: meta.expiresAt });
  if (!known) {
    // 목록에는 이 사진만 더한다(공유 정보를 통째로 다시 쓰지 않는다)
    await c.zAdd(idsKey(id), { score: Date.now(), value: scanId }, { NX: true });
    await c.pExpireAt(idsKey(id), meta.expiresAt);
  }
  return true;
};

/** 올라온 결과들(목록 순서). 깨진 것은 뺀다 */
export const loadScans = async (c: RedisClientType, id: string, meta: ShareMeta): Promise<readonly unknown[]> => {
  if (meta.scanIds.length === 0) return [];
  const raws = await c.mGet(meta.scanIds.map((s) => scanKey(id, s)));
  return raws.flatMap((r) => { const v = parse<unknown>(r); return v === null ? [] : [v]; });
};

/** 차수를 올린다(보낸 사람이 주문했어요·비우기를 눌렀을 때). 친구들은 다음 응답에서 자기 수량을 비운다 */
export const bumpRound = (c: RedisClientType, id: string, meta: ShareMeta, round: number) => c.set(roundKey(id), String(round), { PXAT: meta.expiresAt });

/** 내 상태를 쓰고 모두의 상태를 읽는다. 처음 온 사람인데 자리가 없으면 null */
export const touchLive = async (c: RedisClientType, id: string, meta: ShareMeta, pid: string, state: LiveState): Promise<Readonly<Record<string, LiveState>> | null> => {
  const key = liveKey(id);
  const all = await c.hGetAll(key);
  if (!(pid in all) && Object.keys(all).length >= MAX_PEERS) return null;
  await c.hSet(key, pid, JSON.stringify(state));
  await c.pExpireAt(key, meta.expiresAt);
  const out: Record<string, LiveState> = {};
  for (const [k, v] of Object.entries(all)) { const s = parse<LiveState>(v); if (s && k !== pid) out[k] = s; }
  return out;
};

/** 공유를 끝낸다: 사본을 전부 지우고(목록에 못 오른 사진까지 접두사로 찾는다), 원래 만료 시각까지 「끝냄」 표시만 남긴다 */
export const endShare = async (c: RedisClientType, id: string, meta: ShareMeta): Promise<void> => {
  const keys: string[] = [metaKey(id)];
  for await (const k of c.scanIterator({ MATCH: `${P}${id}:*`, COUNT: 500 })) keys.push(k);
  await c.del(keys);
  await c.zRem(INDEX, `${meta.owner}|${id}`);
  if (meta.expiresAt > Date.now()) await c.set(goneKey(id), '1', { PXAT: meta.expiresAt });
};
