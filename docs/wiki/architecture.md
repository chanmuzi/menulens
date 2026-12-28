# 구조와 파이프라인

> 2026-10-23 기준. 변경 시 이 페이지와 [[log/2026-10]] 를 같이 갱신한다.

## 흐름

1. **클라이언트** `src/lib/image.ts` — `<img>` 디코딩(EXIF 적용) → 긴 변 1280px JPEG(q0.85) → base64.
2. **`POST /api/analyze`** (`api/analyze.ts`, Node.js, 도쿄) — NDJSON 스트림으로 아래 이벤트를 순서대로 보낸다.
   - `ocr` — Upstage Document OCR(`model=ocr`) 결과: 단어 `{id,t,box}`(0~1000 정규화), `rotation`(90° 단위), `tilt`(도), `width`·`height`, `ms`, `used`(실패 시 `error`)
   - `lang` — 번역 방향 `{src, dst, currency}`. `dst` 는 클라이언트가 보낸 앱 언어(`lang` 본문 필드, 없으면 ko), `src` 는 OCR 단어의 문자 체계(한글 vs 가나·한자)로 판정(`api/_lib/direction.ts`), OCR 을 못 썼으면 앱 언어의 반대. 통화는 src 를 따른다(ko→KRW)
   - `mode` — `ocr`(단어 ≥3) 또는 `image`(폴백: 이미지를 직접 보는 프롬프트), `chunks` 수. `image` 면 `reason`: `ocr_error`(OCR 호출 실패)·`few_words`(글자를 거의 못 찾음)·`no_ocr`(키 없음). 클라이언트는 `scan.readVia` 로 저장하고 결과 화면이 폴백 안내 한 줄을 띄운다(2026-12-16)
   - `kind` — 1단계 출력의 첫 키 `"kind"` 가 스트림에 보이는 즉시(항목보다 먼저, 한 번만). 처리 중 화면이 메뉴판/안내문에 맞는 문구로 바뀐다. 추가 호출 없음
   - `item` — 1단계 LLM 항목이 완성될 때마다 `{key:"묶음:순번", item}`. 단어 60개 초과면 읽기 순서로 최대 4묶음을 **병렬** 호출(`api/_lib/chunk.ts`), 파싱은 서버(`api/_lib/itemStream.ts`)
   - `note` — 1단계 문구(안내문은 문단 `{role, lines, text, tr}`)가 완성될 때마다. 안내문은 첫 문단에서 결과 화면을 열어 덮개가 차례로 뜬다(최종본은 `meta.notes`)
   - `meta` — 모든 묶음 완료 후 `kind`(menu/sign/other. other 는 교재·문서·풍경 등 그 밖의 모든 사진, 메뉴판으로 판정했는데 항목이 0개면 서버가 other 로 바꿔 해설을 쓴다)·`shop_name`·`title`(「이모지 제목」, 기록 목록용 자동 제목)·`notes`(비메뉴 문구)
   - `details` — 2단계 LLM: 10개씩 병렬로 `desc/tags/photo_query`(+ 일본어 원문이면 읽기 `kana`). **발음 `pron` 은 모델이 아니라 서버 규칙이 만든다**: 일→한은 `kana`(히라가나 읽기)를 `api/_lib/kanaToHangul.ts` 로 한글로 옮기고 가나가 아니면 비운다, 한→일은 이름 자체를 `api/_lib/hangulToKana.ts` 로 가타카나로 옮긴다(괄호 단위 제외). 규칙 검사는 `node --experimental-strip-types --import ./scripts/bench/register-ts.mjs --test scripts/bench/rules_test.ts scripts/bench/talk_test.ts scripts/bench/order_test.ts`(로더가 `./x.js` import 를 `.ts` 로 푼다). Redis 캐시 적중분은 `cached:true` 로 먼저 온다(캐시 키는 방향별, 일→한은 옛 키 그대로)
   - `summary` — 안내문·기타일 때 `meta` 뒤 한 번: 문단을 넘겨 `summarySystem(d, kind, withImage)` 으로 `{summary, tips(일반 상식 0~2)}`. sign 은 적힌 것만 짧은 요약, other 는 해설(3~6문장). 문단 3개 미만이거나 이미지 폴백이면 사진도 붙인다(문단이 0개여도 사진을 볼 수 있으면 보냄). 실패하면 생략. 클라이언트는 항목·문단이 없어도 summary 가 있으면 결과로 본다
   - `groups` — 메뉴판이고 항목 8개 이상일 때만, 2단계와 **병렬**로 한 번 더 LLM 호출(텍스트만, `GROUPS_SYSTEM`): 1단계가 항목마다 붙인 임시 `group` 을 메뉴판 전체 기준 4~8개 `{name, keys}` 로 합친다. 실패·소수 항목이면 안 보내고 클라이언트가 항목 group/category 로 묶는다(`src/lib/groups.ts`). 목록 표시 시간은 변하지 않고 정리는 목록 후 ≈2s
   - `done` / `error`
3. **클라이언트** `src/App.tsx` — 촬영·앨범 여러 장은 모음 화면(`ConfirmBatchScreen`, 더 찍기·순서)을 거친다. 촬영은 모음 화면에 있는 동안 첫 장을 미리 읽기 시작하고(`prewarm`), 「N장 분석하기」가 그 스캔을 이어받는다(`startScans` 가 batch 에 있는 스캔을 재사용, 빠진 것은 중단). 스캔마다 `AbortController` 를 따로 두어 결과 화면에서 사진을 더 붙여도(`addScans`) 나머지는 계속 돈다. 사진 묶음(`batch: Scan[]`, 한 장이면 하나)을 들고 `currentId` 의 스캔을 보여준다. 여러 장은 `runLimited`(`src/lib/batch.ts`, 동시 3)로 사진마다 `/api/analyze` 스트림을 따로 연다. `kind` 로 `scan.kind`·`kindKnown` 을 먼저 채우고, 항목을 읽기 순서로 끼워 넣고(`insertItem`), `meta` 가 오면 결과 화면으로 전환(`detailing`), `details` 로 카드를 채우고 `groups` 로 카드 묶음을 바꾼다. 완료 스캔은 IndexedDB(`src/lib/db.ts`, 목록 `scans` + 사진 `images` 두 저장소, 사진은 결과 화면을 열 때만 읽음)에 건수 제한 없이 저장하고(목록 레코드에는 168px 썸네일 `thumb`·자동 제목 `autoTitle`·고친 이름 `userTitle` 이 함께 들고, 옛 기록 썸네일은 앱을 열 때 `backfillThumbs` 가 채운다. 제목 규칙은 `src/lib/history.ts`), 홈에는 최근 5건·전체는 `HistoryScreen` 에서 본다. 화면 전환은 `route` 상태 하나로 하고, 기록을 연 곳(`origin`: 홈·전체 보기)을 기억해 결과·대화 화면의 ◀ 가 그리로 돌아간다. 화면이 바뀔 때 창 스크롤은 `src/lib/useScreenScroll.ts` 가 맞춘다(새 화면 맨 위, 목록 복귀는 보던 자리). 부드러운 스크롤이 멈춘 뒤에 할 일(안내문 줄 깜빡임)은 `src/lib/scrollSettle.ts`. 시스템 뒤로 가기는 `src/lib/backNav.ts`: App 이 화면마다 「한 단계 뒤로」(`useBackScreen`, ◀ 와 같은 함수)를, 시트·팝업이 열린 동안 닫기(`useBackLayer`)를 등록한다. 깊이(화면 깊이 + 열린 겹 수)만큼 방문 기록에 번호 단 칸을 쌓고 popstate 로 한 단계씩 받는다. Escape 도 같은 스택(`scrollRestoration = 'manual'`). IndexedDB 를 못 쓰는 환경만 localStorage 5건 폴백.

4. **`POST /api/chat`** (`api/chat.ts`, `api/_lib/chatPrompt.ts` 의 종류·방향별 `chatSystem(kind, photos, lang)`) — 결과 화면 챗. 답은 사진의 번역 언어(`lang.dst`, 클라이언트가 지금 보는 사진의 `Scan.lang` 을 보냄, 없으면 일→한)로 쓰고 프로토콜 표시(`[사진 필요]`·`참조:`)는 답 언어와 상관없이 한국어. 입력은 묶음 사진 전부의 항목·문구 축약 JSON(`src/lib/chat.ts` `chatContext`, 묶음이면 항목 키 「사진번호-묶음:순번」과 `p`, `photos`, `lang`) + 맥락 항목 + 질문 + 최근 대화 6턴 + (필요 시) 사진 한 장과 그 번호 `imagePhoto`. NDJSON `delta`/`done{refs,sawImage}`/`need_image{photo}`/`error`. 모델이 `[사진 필요]`(묶음이면 `[사진 필요: n]`) 만 내면 서버가 `need_image` 로 끝내고 클라이언트(`ChatPopup`)가 그 사진을 붙여 다시 묻는다(질문당 최대 2장). 사진을 붙였는데 같은 장을 또 달라고 하면 「찾지 못했어요」로 끝낸다. 답 끝 「참조: k,k」 줄은 서버가 떼어 `done.text`·`refs` 로 보내고, 스트리밍 중에는 클라이언트 `stripRefs` 가 임시로 뗀다.

5. **`POST /api/stt`** (`api/stt.ts`, `api/_lib/stt.ts`) — 대화 통역 음성 인식. 본문은 녹음 파일 그대로(`content-type: audio/*`, 3MB 상한), 헤더 `x-lang: ko|ja`. Groq `whisper-large-v3-turbo` → 한도(429)·5xx·키 오류면 Gemini `gemini-3.5-transcribe`(Interactions API) → 둘 다 실패면 503 `{error:'stt_unavailable', retryAfter}`. Whisper 는 무음에도 「감사합니다」를 지어내므로 소리가 작거나 짧은 녹음은 클라이언트가 보내지 않는다.
5-1. **클라이언트 대화 통역** (`src/screens/TalkScreen.tsx`) — 말하기는 `recorder.ts`(MediaRecorder: iPhone audio/mp4, Chrome audio/webm, AnalyserNode 로 소리 크기를 재 말이 끝나고 자동 완료 시간(`TalkPrefs.endMs`, 기본 1.3s, 0 = 직접)만큼 조용하면 끝, 말소리 0.3s 미만이면 보내지 않음) → `/api/stt` → 마디 추가 → `/api/talk` translate 의 `field` 를 받는 대로 `applyFields`(입력 언어가 상대 언어면 상대 말로). 대화의 언어는 `Talk.lang {me, them}`(만들 때의 앱 언어, 옛 기록은 `upgradeTalk` 로 한→일). 마디가 끝날 때마다 `talkStore`(IndexedDB `menulens-talk`, 스캔 DB 와 별개, 실패 시 localStorage 20건)에 저장. 결정은 [[decisions-talk]].
6. **`POST /api/talk`** (`api/talk.ts`, 프롬프트 `api/_lib/talkPrompt.ts`, 호출 `api/_lib/claude.ts`) — 대화 통역의 글자 쪽. 본문 `lang {me}` 가 대화의 내 언어(없으면 ko)이고 프롬프트 3종은 방향 함수(`translateSystem/askSystem/titleSystem`). `mode:'translate'` 는 NDJSON `field{k,v}`(값이 닫힌 문자열 필드부터: `lang` → 번역문 `ja`/`ko` → `fixed`(오인식 고친 원문) → `kana`(상대가 일본어일 때)·`en`) 뒤 **서버 규칙 발음** `pron`(상대 일본어: `kana`→한글, 한국어: 번역문→가타카나, 내 말만. 모델의 pron 은 버림) → `done{result,via}`. `mode:'ask'`(AI 도우미)는 `delta`/`done`(끝 「말해 볼 문장」 줄의 발음을 규칙으로 바꿔 `done.text`. 모델이 히라가나 읽기를 빼먹으면 `kanaSystem` 으로 읽기만 한 번 더 받아 만든다, 출력 한도 1500), `mode:'say'`(AI 도우미·메뉴판 챗 「번역」, 메뉴판 챗은 `menu [{src,tr}]` 80개까지 붙여 메뉴 이름을 메뉴판 표기대로)는 JSON `{to, text, kana, pron, via}`(묻는 말을 설명 없이 옮김: 내 언어 → 상대 언어 + 규칙 발음, 상대 언어 → 내 언어. 모델이 JSON 을 고쳐 두 번 쓰면 마지막 것), `mode:'title'` 은 `{title}`. LLM 은 `_lib/llm` 의 제공자(기본이 Timely 이면 402·429·한도 문구에 Anthropic 직접 키로 한 번 더, `via` 로 구분).

LLM 호출은 전부 `api/_lib/llm.ts` 를 거친다(2026-11-01). 제공자는 `LLM_PROVIDER`(timely·anthropic·openai·upstage·openrouter, 비우면 키가 있는 순서)로 고르고, 요청은 한 형태(`LlmRequest`: system·messages·maxTokens·think)로 쓰면 Anthropic Messages / OpenAI Chat Completions 형식으로 바꿔 보낸다. 글자만 받는 모델(Solar)이면 `llmVision()` 이 false → 분석의 이미지 폴백은 `error code:no_vision`, 챗은 사진을 빼고 보낸다. 모델 기본값·키·예비 경로는 [[deploy-and-env]] §LLM 제공자. 프롬프트 5종은 방향 `{src, dst}` 를 받는 함수(`api/_lib/prompt.ts`): `stage1System`(짧은 구조화, 끝에 기록용 `emoji`·`title`), `stage2System`(설명·읽기), `groupsSystem`(카드 묶음 정리), `summarySystem`(안내문 요약·기타 해설), `imageSystem`(폴백). 본문은 한국어로 쓰고 원문·대상 언어, 나라, 가격 규칙(엔: 세전/세후, 원: 「9.0」= 9,000원·세금 포함)만 바꾼다. 분류·태그는 앱 내부 코드라 어느 방향이든 한국어 값. 챗은 `api/_lib/chatPrompt.ts` 의 `chatSystem(kind, photos, lang)`(답 언어는 `lang.dst`), 아이콘 생성은 `api/icon.ts`.

## 같이 보기 (공유, 2026-12-28)

결과 화면의 「같이 보기」가 묶음의 사본을 서버(Redis)에 24시간 맡기고 링크 `/#s=<id>`(QR)를 만든다. 친구는 초대 코드 없이 그 링크를 열어 같은 결과 화면을 보기 전용 틀로 본다(`GuestScreen` → `ResultScreen` 의 `guest`). 기록의 정본은 보낸 사람의 브라우저이고 서버에는 사본만 있다.

- **id 가 열쇠**: 공유 id 는 128비트 난수이고 주소의 `#` 뒤에 있어 서버 기록에 남지 않는다. 친구 쪽 호출(조회·사진·상태)은 초대 코드를 요구하지 않는다. LLM 은 부르지 않는다(챗·아이콘 생성 없음).
- **보낸 기기**: 만들기·올리기는 초대 코드와 기기 id(`x-share-device`, localStorage `menulens.deviceId`)가 맞아야 하고, 끝내기는 기기 id 가 맞아야 한다. 기기 id 는 친구에게 가지 않는다(상태에 쓰는 참가자 id 는 공유마다 따로 짓는다).
- **올리기**: 다 읽은 사진(status done)을 하나씩 사진(JPEG, 200KB 를 목표로 줄임, 서버 상한 220KB) → 결과(사진·썸네일·OCR 글자 제외, 300KB 까지) 순으로 올린다. 공유 뒤에 붙인 사진도 올라간다(최대 6장). 서버는 사진 목록과 차수를 공유 정보와 다른 키에 둔다(올리기와 차수 올리기가 겹쳐도 서로 덮어쓰지 않는다).
- **상태 주고받기**: 양쪽이 2.5초마다(화면이 가려지면 쉼, 바꾸면 곧바로) `POST ?live=1` 로 보고 있는 곳과 담은 수량을 보내고 다른 사람들의 것을 받는다. 수량은 사람별로 따로 두고 화면에서 더한다(동시에 눌러도 덮어쓰지 않는다). 12초 넘게 소식이 없으면 「보는 중」 표시에서 빠지고 담은 수량은 남는다.
- **차수**: 보낸 사람이 「주문했어요」·「비우기」를 누르면 차수(round)를 올린다. 서버는 지난 차수의 수량을 빈 것으로 돌려주고, 친구 화면은 자기 수량을 비운다.
- **끝**: 「공유 끝내기」는 서버 사본을 바로 지우고 「끝냄」 표시만 원래 만료 시각까지 남긴다(친구 화면: 410 → 「공유가 끝났어요」, 표시가 없으면 404 → 「24시간이 지났어요」). 끝날 때 친구가 담은 수량은 보낸 사람의 주문서로 옮긴다(기기 한도 안내에서 다른 기록의 공유를 끝낼 때도 한 번 받아 그 기록의 주문서에 더한다). 기록을 지우면 그 기록의 공유도 끝낸다.
- **친구 화면의 저장**: 친구가 담은 수량은 `menulens.guest.<공유 id>.order` 에 둔다. 사본의 사진 id 가 보낸 사람 기록의 id 와 같아서, 내 기록의 키(`menulens.order.<사진>`·`menulens.ordered.<사진>`)를 쓰면 보낸 사람이 자기 링크를 같은 브라우저에서 열 때 겹친다. 친구 화면은 주문한 것(차수 기록)을 읽지도 쓰지도 않는다.
- **한도**: 기기당 3개, 서버 전체 20개(차면 거절, 남의 공유는 지우지 않음), 한 공유에 8명, 저장소 사용량 24MB 초과 시 거절. 키는 [[deploy-and-env]] §Redis 키.

## 파일 지도

```
api/            Vercel Functions (Node.js, Web 표준 fetch 핸들러, ESM — 상대 import 에 .js 확장자 필수)
  analyze.ts 파이프라인 본체   chat.ts 결과 화면 챗   icon.ts 도트 아이콘 격자 생성(상위 모델 → 폴백)   auth.ts 초대 코드   rate.ts 환율
  photo.ts Commons 사진(사진 토글이 비활성이라 호출되지 않음, 경로는 살아 있음)   stt.ts 대화 음성 인식   talk.ts 대화 번역·도우미·제목
  share.ts 같이 보기(공유 사본 24시간 보관, 상태 주고받기, 끝내기. 친구 쪽 호출은 초대 코드 없이 열린다)
  _lib/  access(초대 코드) ocr chunk itemStream prompt(방향별 함수) direction(원문 언어 판정·통화) kanaToHangul·hangulToKana(발음 규칙) chatPrompt kv(Redis) cache(설명 캐시 180일, 방향별 키) iconCache(아이콘 365일) debugStore(진단 20건·7일) pixel(서버 팔레트) http
         stt(Groq → Gemini) llm(제공자 선택·요청 형식 변환·스트리밍 읽기, talk 의 한도 시 Anthropic 예비 경로) talkPrompt(번역·제목·도우미, 방향 함수) talkPron(통역 규칙 발음·「말해 볼 문장」 발음) sayLine(「말해 볼 문장」 파서, 클라이언트도 import)
         shareRules(같이 보기 한도·입력 검사, 순수) shareStore(같이 보기 Redis 키·만료)
src/
  App.tsx       화면 상태 머신 gate → home ⇄ history → confirm(모음·자르기) → processing → result, home ⇄ talk(대화 통역), 스캔 오케스트레이션(runScan·startScans·addScans), 대화 목록·이름 고치기·지우기
  screens/      Gate Home(사진·대화 탭) History(사진·대화 탭) ConfirmBatch Crop Processing Result(OverlayView·CardsView·NoticePanel·ItemSheet·OrderSheet(아래 OrderHistory)·ChatPopup·ShareSheet(같이 보기: QR·링크·끝내기)) LeaveDialog(중단 확인) Guest(공유 링크로 연 친구 화면)
                Talk(대화 통역: 말풍선·말하기·글로 쓰기·표시 언어) TalkHelper(AI 도우미 시트: 「번역」 켜기·마이크)
  components/   NoticeCovers(안내문 문단 덮개·번호) MenuPhoto(회전·기울기·확대·핀치 줌) BatchStrip(사진 띠·더 찍기) ScanRow(기록 줄) DotGlyph(연필·휴지통·카메라·말풍선 등 10×10, Segmented 의 icon)
                TalkBubble(말풍선 세 줄) ShowBig(크게 보여주기) TalkRow(대화 기록 줄)
                ConfirmDialog(지우기 확인) RenameDialog(이름 고치기) ChatFab ToTopFab(맨 위로) OrderBar QtyStepper CropBox InstallHint PixelIcon Segmented ProgressBlocks ItemImage TopBar ShareBanner(같이 보는 중·남은 시간) QrCode(`qrcode-generator`)
  lib/          image api scan(정규화·unionBox·applyDetails) coverLayout(덮개/번호 판정·글자 맞춤) sample(덮개 배경·글자색) icons(키워드 우선) iconStore pixel kind(종류별 문구)
                order(주문 수량·묶음 줄·주문 언어 기준) orderText(주문 문구 조립, 순수 함수: 원문 언어별 틀, 발음은 `api/_lib/hangulToKana.ts` 를 클라이언트가 직접 import — 의존성 없는 순수 함수라 양쪽에서 쓴다, node 전용 모듈을 넣지 말 것. 검사 `node --experimental-strip-types --test scripts/bench/order_test.ts`) orderHistory(주문한 것: 차수별 기록, localStorage `menulens.ordered.<scanId>`, 기록 지우기 때 같이 지움. 검사 `scripts/bench/order_history_test.ts`) money(통화·환산)
                upgrade(빈 스캔 기본값·옛 기록 변환: 2026-10-31 필드 중립화 이전 키 name_ja 등을 name/tr 로) history(기록 묶음·제목 규칙) when(날짜·요일·12시간제) storage(저장 큐·이름 고치기·썸네일 채우기·홈 탭·대화 화면 설정) db(IndexedDB) thumb(168px 썸네일) batch(runLimited)
                share(같이 보기 순수 규칙: 수량 합치기·보는 메뉴·남은 시간·링크, 검사 `scripts/bench/share_test.ts`) shareScan(받은 사본 → 스캔) shareStore(기기 id·내 공유 목록·친구 참가자 id·친구가 담은 수량, localStorage) shareApi(/api/share 호출) shareImage(공유용 사진을 200KB 목표로 줄임) useShare(세션 훅: 열기·올리기·주기 호출·끝내기) useNow
                groups chat order(묶음 전체 수량 BatchOrder·주문 문구) money(통화별 표기·양방향 환산 formatMoney/formatConverted/splitMoney) crop clipboard drop platform photos savePhoto(묶음 전부 공유) version
                talk(마디·말풍선 언어·제목·「말해 볼 문장」) talkApi(/api/stt·/api/talk) talkStore(IndexedDB menulens-talk) ndjson(스트림 줄 읽기: chat·talkApi 공용) recorder(녹음·소리 크기·무음 거르기·자동 완료 시간) useVoiceInput(말해서 묻기 훅: 녹음 → /api/stt → onText, AI 도우미·메뉴판 챗 공용, 숨길 때 cancel)
  styles/       global.css(토큰·픽셀 프레임·애니메이션) pixel-icons.css(생성: scripts/px_icons.py)
  i18n/         lang(앱 언어 ko|ja: 기기 언어 기본, localStorage menulens.lang, useLang) index(useT·dict) ko/·ja/ 네임스페이스 사전(common data home history confirm processing result order chat talk lib tips app). 화면은 useT(), lib 은 호출 시점 dict()
scripts/bench/  벤치·진단 스크립트(smoke.mjs 배포 스모크)        scripts/bootstrap/  처음 세팅 마법사(pnpm bootstrap: prompt·env·providers·vercel)        docs/wiki/   이 위키        vite-plugin-dev-api.ts  로컬에서 api/ 실행
.claude/skills/ pixel-icon(아이콘 제작) menulens-setup(온보딩 인터뷰, /menulens-setup)
```

## 검증

- `pnpm build` = tsc + vite. 로컬 `pnpm dev` 는 `.env` 를 읽어 `api/` 를 같은 프로세스에서 돌린다.
- 브라우저 흐름: 세션 scratchpad 에 `playwright-core` 를 설치하고 `chromium.launch({ channel: 'chrome' })` 으로 390×844 화면을 돌린다.
  표준 흐름 = 코드 입력 → 앨범 input 에 테스트 이미지 → 결과 화면(`button[aria-label="홈으로"]`) 대기 → 카드/오버레이 캡처.
  테스트 이미지는 `scripts/bench/make_menu_*.py`(세로쓰기 短冊 8개, 기울어진 가로 14개)·`make_sign.py`(그라데이션 종이 위 안내 5줄) 로 생성.
- 프로덕션 스모크: `node scripts/bench/smoke.mjs <주소>` 가 함수 9개(앱 셸·version·auth·rate·analyze·chat·talk·stt·icon·share)를 한 번에 친다. stt 는 macOS `say` 합성 음성(`talk_stt.mjs` 와 같은 방식), analyze 는 `make_menu_tilted.py` 합성 메뉴판이고 **OCR 경로(`mode: ocr`)여야 통과**(이미지 폴백이면 Upstage 키·호출 문제라 실패, 2026-12-16). 표로 출력하고 실패가 있으면 종료 코드 1.
- Safari 실기기 전용(공유 시트·핀치·카메라)은 재현 불가 → 사용자 확인 요청.

## 아이콘 생성 (2026-10-20)

- 매칭 순서와 보유 목록은 [[icons]]. 매칭 실패 항목은 `icon: 'camera'` 자리표시 → `ItemImage` 가 `src/lib/iconStore.ts` 로 300ms 묶음 요청 → `api/icon.ts` 가 Redis 캐시 확인 후 없는 것만 상위 모델로 생성(한 요청 12개·동시 4개) → 기기 localStorage 에 저장하고 즉시 교체.
- 비용: 메뉴명당 1회(Redis 1년 캐시). 실패한 이름은 세션 동안 재요청하지 않는다.

