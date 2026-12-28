/**
 * 같이 보기(공유). 결과 묶음의 사본을 24시간 맡아 두고, 링크·QR 로 연 친구와 보고 있는 메뉴·담은 수량을 주고받는다.
 *   POST   /api/share                  { device, title } → { id, expiresAt }            (초대 코드 필요)
 *   PUT    /api/share?id=&img=<사진>    JPEG 바이트                                       (초대 코드 + 보낸 기기)
 *   PUT    /api/share?id=&scan=<사진>   결과 JSON(사진 제외)                               (초대 코드 + 보낸 기기)
 *   GET    /api/share?id=              → { title, expiresAt, round, scans }              (링크를 아는 사람)
 *   GET    /api/share?id=&img=<사진>    → JPEG
 *   POST   /api/share?id=&live=1       { pid, view, order, round } → { now, expiresAt, round, scanIds, peers }
 *   DELETE /api/share?id=              공유 끝내기                                        (보낸 기기)
 * 친구 쪽 호출은 초대 코드 없이 열린다: 추측할 수 없는 id(128비트)가 열쇠이고, LLM 을 부르지 않으며 받는 값은 크기를 제한한다.
 * 끝났으면 410 { error: 'ended' }, 없거나 시간이 지났으면 404 { error: 'gone' }.
 */
import { randomBytes } from 'node:crypto';
import { codeFrom, isAllowed } from './_lib/access.js';
import { errorJson, json } from './_lib/http.js';
import { kv } from './_lib/kv.js';
import { cleanOrder, cleanRound, cleanView, isId, isJpeg, isScanId, limitError, MAX_IMAGE_BYTES, MAX_SCAN_BYTES, SHARE_TTL_MS, visibleOrder, type LiveState } from './_lib/shareRules.js';
import { activeMembers, bumpRound, createShare, endShare, getImage, loadMeta, loadScans, putImage, putScan, storageFull, touchLive, wasEnded, type ShareMeta } from './_lib/shareStore.js';

const NO_STORE = { 'cache-control': 'no-store' };
const deviceFrom = (req: Request): string | null => req.headers.get('x-share-device');

const handler = async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  const c = await kv();
  if (!c) return errorJson('no_store', 503);
  const now = Date.now();

  try {
    if (!id) {
      if (req.method !== 'POST') return errorJson('method not allowed', 405);
      if (!isAllowed(codeFrom(req))) return errorJson('invalid access code', 401);
      const body = (await req.json().catch(() => ({}))) as { device?: unknown; title?: unknown };
      if (!isId(body.device)) return errorJson('bad device', 400);
      const full = limitError(await activeMembers(c, now), body.device);
      if (full) return errorJson(full, 409);
      if (await storageFull(c)) return errorJson('storage_full', 507);
      const newId = randomBytes(16).toString('base64url');
      const meta: ShareMeta = { owner: body.device, title: typeof body.title === 'string' ? body.title.slice(0, 80) : '', createdAt: now, expiresAt: now + SHARE_TTL_MS, scanIds: [], round: 0 };
      await createShare(c, newId, meta);
      return json({ id: newId, expiresAt: meta.expiresAt }, 200, NO_STORE);
    }

    if (!isId(id)) return errorJson('gone', 404);
    const meta = await loadMeta(c, id);
    if (!meta || meta.expiresAt <= now) {
      // 이미 끝난 공유를 다시 끝내는 것은 성공으로 본다(기록을 지우며 끝내기를 여러 번 부를 수 있다)
      if (req.method === 'DELETE') return json({ ok: true }, 200, NO_STORE);
      return (await wasEnded(c, id)) ? errorJson('ended', 410) : errorJson('gone', 404);
    }
    const isOwner = deviceFrom(req) === meta.owner;
    const img = url.searchParams.get('img');
    const scan = url.searchParams.get('scan');

    if (req.method === 'GET') {
      if (img) {
        if (!isScanId(img)) return errorJson('not found', 404);
        const bytes = await getImage(c, id, img);
        if (!bytes) return errorJson('not found', 404);
        return new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=86400' } });
      }
      return json({ title: meta.title, expiresAt: meta.expiresAt, round: meta.round, scans: await loadScans(c, id, meta) }, 200, NO_STORE);
    }

    if (req.method === 'PUT') {
      if (!isAllowed(codeFrom(req))) return errorJson('invalid access code', 401);
      if (!isOwner) return errorJson('forbidden', 403);
      if (img) {
        if (!isScanId(img)) return errorJson('bad id', 400);
        const bytes = Buffer.from(await req.arrayBuffer());
        if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return errorJson('too_large', 413);
        if (!isJpeg(bytes)) return errorJson('bad image', 400);
        if (await storageFull(c)) return errorJson('storage_full', 507);
        return (await putImage(c, id, img, bytes, meta.expiresAt)) ? json({ ok: true }, 200, NO_STORE) : errorJson('too_many', 409);
      }
      if (scan) {
        if (!isScanId(scan)) return errorJson('bad id', 400);
        const text = await req.text();
        // 한글·가나는 글자당 3바이트라 글자 수가 아니라 저장되는 바이트로 잰다
        if (text.length === 0 || Buffer.byteLength(text) > MAX_SCAN_BYTES) return errorJson('too_large', 413);
        try { JSON.parse(text); } catch { return errorJson('bad json', 400); }
        if (await storageFull(c)) return errorJson('storage_full', 507);
        return (await putScan(c, id, meta, scan, text)) ? json({ ok: true }, 200, NO_STORE) : errorJson('too_many', 409);
      }
      return errorJson('bad request', 400);
    }

    if (req.method === 'POST' && url.searchParams.get('live')) {
      const body = (await req.json().catch(() => ({}))) as { pid?: unknown; view?: unknown; order?: unknown; round?: unknown };
      if (!isId(body.pid)) return errorJson('bad pid', 400);
      // 차수는 보낸 사람만 올린다. 친구는 서버 차수를 따라간다
      const asked = cleanRound(body.round);
      const round = isOwner && asked > meta.round ? asked : meta.round;
      if (round !== meta.round) await bumpRound(c, id, meta, round);
      const state: LiveState = { host: isOwner, view: cleanView(body.view), order: cleanOrder(body.order), round: Math.min(asked, round), seen: now };
      const others = await touchLive(c, id, meta, body.pid, state);
      if (!others) return errorJson('crowded', 429);
      const peers = Object.entries(others).map(([pid, s]) => ({ pid, host: s.host, view: s.view, order: visibleOrder(s, round), seen: s.seen }));
      return json({ now, expiresAt: meta.expiresAt, round, scanIds: meta.scanIds, peers }, 200, NO_STORE);
    }

    if (req.method === 'DELETE') {
      if (!isOwner) return errorJson('forbidden', 403);
      await endShare(c, id, meta);
      return json({ ok: true }, 200, NO_STORE);
    }
    return errorJson('method not allowed', 405);
  } catch (e) {
    console.error('[share]', String(e));
    return errorJson('store_error', 502);
  }
};

export default { fetch: handler };
