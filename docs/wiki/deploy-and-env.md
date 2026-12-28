# 배포와 환경

## Vercel

> **배포 중단과 재개(2026-11-01, PR #74~#77)**: 저장소 공개를 앞두고 사용자 결정으로 프로덕션을 내렸는데, 배포본만 지우려던 `vercel rm menulens` 가 **프로젝트를 통째로 삭제**했다(에이전트 실수. `vercel rm <프로젝트명>` 은 프로젝트 삭제다. 배포본 하나는 배포 URL 을 넘긴다). 환경변수 값은 로컬 `.env` 에 전부 있었고 Redis Cloud 저장소는 프로젝트와 별개라 살아 있었다. 같은 날 캡처를 위해 `pnpm bootstrap` 의 Vercel 단계로 프로젝트 `menulens` 를 다시 만들고(환경변수 7개 + `ANTHROPIC_API_KEY` 는 따로 추가, GitHub 연결, 첫 배포) 재개했다. 재생성으로 자동 도메인이 `menulens-one` 으로 바뀌었는데, **브라우저 기록(IndexedDB)은 도메인 단위라 새 주소에서는 기록이 비어 보였다**(사용자 보고 11-02). 그래서 옛 자동 도메인 `menulens-psi.vercel.app` 를 `vercel domains add` 로 다시 붙여 주소를 원래대로 했고(두 도메인이 같은 배포를 가리킴), 홈 화면 앱과 기록이 재설치 없이 그대로 살아났다. 교훈: **재생성 때는 옛 도메인을 반드시 다시 붙인다**(AGENTS 절대 규칙 2). GitHub 홈페이지 필드는 비워 둔다. `DEBUG_STORE` 는 넣지 않았다(기본 꺼짐).
> **11-02 다시 내림(PR #80)**: 캡처가 끝나 사용자 결정으로 배포본 7건을 URL 로 하나씩 지우고(`vercel rm <배포 URL>`, 프로젝트명이 아님) `vercel git disconnect` 로 Git 연결을 끊었다. **프로젝트 `menulens`·환경변수 8개·도메인 2개(`menulens-psi`, `menulens-one`)·Redis 는 그대로**라 되살리면 홈 화면 앱과 기기 기록이 그대로 돌아온다. 되살리기: `npx vercel git connect`(저장소 다시 연결) → main 에 merge 또는 `pnpm bootstrap` Vercel 단계(배포본이 없을 때만 첫 `deploy --prod` 허용) → `node scripts/bench/smoke.mjs <주소>`.
> **11-04 재개(PR #81)**: 사용자 요청으로 `npx vercel git connect --yes` 로 저장소를 다시 연결하고(프로젝트·환경변수 8개·도메인 2개는 그대로였음) 이 문서 PR 을 main 에 merge 해 첫 배포를 일으켰다. `deploy --prod` 는 쓰지 않았다. 확인은 merge 커밋 기준 READY + `smoke.mjs`.
> **11-05 다시 내림(PR #82)**: 사용자 요청으로 `vercel git disconnect` 먼저(문서 PR merge 가 배포를 일으키지 않게) → 문서 PR merge → 배포본 2건(merge 커밋·브랜치 커밋)을 URL 로 삭제. 프로젝트·환경변수 8개·도메인 2개·Redis 유지. 되살리기는 위와 같다.
> **11-09 재개(PR #83 에서 문서 반영)**: 사용자 요청으로 `npx vercel git connect --yes` 후, merge 할 커밋이 없어 Vercel API `POST /v13/deployments`(`gitSource`: GitHub `main` HEAD `84c7b2e`, `target: production`)로 Git 기반 배포를 한 번 만들었다. 로컬 파일 업로드가 아니라 main push 자동 배포와 같은 소스다. READY + `smoke.mjs` 통과. 이후 반영은 다시 merge 로만.
> **12-16 키 교체 후 재배포(PR #87 에서 문서 반영)**: 사용자가 Anthropic 키를 교체하면서, 환경변수만 바꾸고 배포를 새로 하지 않으면 반영되지 않아 사용자 허락을 받고 `npx vercel redeploy <현재 프로덕션 배포 URL> --environment production` 으로 같은 커밋(`dd5a6db`)을 다시 배포했다. 코드 변경은 없다. 그 스모크에서 Timely 키가 무효(401)로 드러나 키를 새로 받아 한 번 더 재배포했고 `smoke.mjs` 모두 통과. 절차는 아래 §API 키 교체.

- 프로젝트 `menulens`(Hobby). GitHub `chanmuzi/menulens` 연동 → **main push = 프로덕션 배포**. `npx vercel` 직접 배포(프리뷰·`--prod`)는 쓰지 않는다. 프로덕션은 merge 로만(CLAUDE.md). 배포 상태는 `npx vercel api "/v6/deployments?projectId=menulens&target=production&limit=3"` 로 커밋별 READY 를 확인한다.
- **프리뷰 배포는 쓰지 않는다**(2026-10-21 결정). 브랜치 푸시마다 Vercel 이 프리뷰를 만들지만 ① Preview 환경에 `ACCESS_CODES`·`UPSTAGE_API_KEY`·`TIMELY_API_KEY` 가 없고(Production 전용)
  ② 배포 보호(Vercel Authentication)가 켜져 있어 모든 요청이 `vercel.com/sso-api` 로 302 된다. 그래서 실기기 확인은 merge 후 프로덕션에서 한다(AGENTS.md 「작업 완료 프로토콜」 6).
  프리뷰를 살리려면 대시보드에서 보호 해제·우회 토큰 발급·Preview 환경변수 추가가 필요한데, 모두 사용자 결정 사항(절대 규칙 3).
- 런타임: **Node.js**(2026-10-20 Edge 에서 전환). 이유: Redis TCP 필요, Edge 의 25초 첫 응답 제한 해제. `vercel.json` 에 리전 `hnd1`(도쿄)·`maxDuration 120`.
- Node ESM 주의: `api/` 의 상대 import 는 `.js` 확장자 필수(없으면 FUNCTION_INVOCATION_FAILED).
- **요청 취소**: Node 함수는 `vercel.json` `functions["api/*.ts"].supportsCancellation: true` 가 있어야 클라이언트가 끊었을 때 `request.signal` 이 abort 되고 함수가 종료된다(기본 꺼짐). `/api/analyze`·`/api/chat` 이 이 signal 을 상류 fetch 에 넘긴다. 참고: https://vercel.com/changelog/node-js-vercel-functions-now-support-per-path-request-cancellation
- iOS 홈 화면 앱은 시작 페이지를 오래 캐시한다 → 빌드마다 `version.json` 을 내고 앱이 열릴 때 비교해 다르면 1회 새로고침(`src/lib/version.ts`).

## 처음 세팅 마법사 (2026-11-01, PR #76)

`pnpm bootstrap`(`scripts/bootstrap/`, 표준 라이브러리만): 기능(사진만 / +대화 통역) → LLM 제공자 → 필요한 키만 터미널에서 숨겨 받아 무료 조회(모델 목록) 한 번으로 생존 확인 → 초대 코드(후보 제안) → Redis(선택, AUTH+PING) → `.env`(권한 600, 모르는 줄 보존) → Vercel(선택: `project add` → `link` → `env add`(stdin) → `git connect` → `deploy --prod` → `/api/rate`·`/api/auth` 스모크). `--check` 는 질문 없이 확인만, `--env`·`--project`·`--skip-vercel` 옵션. 에이전트용 절차는 `.claude/skills/menulens-setup/SKILL.md`(`/menulens-setup`): 키 값은 채팅에 받지 않고 결정과 안내만 한다.

## 환경변수 (프로덕션)

| 이름 | 용도 | 비고 |
|---|---|---|
| `LLM_PROVIDER` | LLM 제공자 `timely`·`anthropic`·`openai`·`upstage`·`openrouter`. 비우면 키가 있는 순서(timely → anthropic → openai → upstage) | 아래 §LLM 제공자. 프로덕션에 변수는 등록돼 있고(Secret 이라 값은 안 보임) 동작은 Timely(함수 로그 `[llm] timely …`, 2026-12-16 확인) |
| `TIMELY_API_KEY` | LLM(Timely Router, Anthropic 호환) | 서버 전용 |
| `ANTHROPIC_API_KEY` | LLM(Anthropic 직접). 제공자가 Timely 일 때는 대화 통역의 **예비** 경로(402·429·한도 문구로 거절할 때만) | 서버 전용. auto-reload 끔(소진 시 호출만 멈춤) |
| `OPENAI_API_KEY` · `OPENROUTER_API_KEY` | 다른 LLM 제공자 키(쓸 때만) | 서버 전용 |
| `LLM_MODEL` · `LLM_ICON_MODEL` · `LLM_API_KEY` · `LLM_BASE_URL` | 제공자 기본값 덮어쓰기(모델, 아이콘 생성용 상위 모델, 키, 주소) | 선택 |
| `GROQ_API_KEY` | 대화 통역 음성 인식 기본(Groq Whisper) | 서버 전용. 무료 등급 |
| `GEMINI_API_KEY` | 음성 인식 예비(Gemini 받아쓰기 모델) | 서버 전용. 무료 등급(입력·출력이 Google 제품 개선에 쓰일 수 있음) |
| `UPSTAGE_API_KEY` | OCR. `LLM_PROVIDER=upstage` 면 Solar 의 키도 겸한다 | 서버 전용 |
| `ACCESS_CODES` | 초대 코드(쉼표 구분) | 배포 환경에서 비어 있으면 **전체 거부**. 실제 값은 문서에 쓰지 않는다 |
| `REDIS_URL` | 설명 캐시·진단 저장·같이 보기 사본 | Vercel Storage 에서 Redis 추가 시 자동 등록 |
| `DEBUG_STORE` | `1` 이면 최근 스캔 보관 | 운용 기준은 [[debug-store]] |
| `VERCEL` | 배포 환경 판정(`api/_lib/access.ts`) | Vercel 이 자동 주입, 설정 불필요. 있으면 `ACCESS_CODES` 가 비었을 때 전부 거부 |

로컬은 `.env`(미추적)에 같은 이름. `pnpm dev` 가 읽는다.

## LLM 제공자 (2026-11-01, PR #72)

모든 LLM 호출은 `api/_lib/llm.ts` 하나로 간다. 공개 저장소를 따라 배포하는 사람이 Timely Router 계정 없이도 돌릴 수 있게 제공자를 환경변수로 뽑았다.

| `LLM_PROVIDER` | 형식 | 기본 모델 | 아이콘 상위 모델 | 이미지 입력 | 비고 |
|---|---|---|---|---|---|
| `timely` | Anthropic Messages | `claude-sonnet-5-5` | `claude-opus-5-5` | ○ | 프로덕션 현재 경로 |
| `anthropic` | Anthropic Messages | `claude-sonnet-5-5` | `claude-opus-5-5` | ○ | **README 권장**. 키 하나로 전 기능 |
| `openai` | OpenAI Chat Completions | `gpt-5.4-mini` | (기본 모델) | ○ | `reasoning_effort: low` |
| `upstage` | OpenAI Chat Completions | `solar-pro4` | (기본 모델) | ✕ | OCR 과 같은 키 하나로 OCR + LLM. 글자가 없는 사진은 분석 불가(`no_vision`), 챗은 사진 없이, 도트 아이콘 생성은 격자 형식을 잘 못 지켜 기본 아이콘으로 남는다 |
| `openrouter` | Anthropic Messages(Bearer) | 없음(`LLM_MODEL` 필수) | 없음 | ○ | 미검증 |

- 사고는 `think`: 'low'(Anthropic adaptive + effort low / OpenAI reasoning_effort low / Solar 는 추론 끔) · 'off'(Anthropic between_tools, 번역·제목). 2026-11-01 합성 메뉴판 14항목 스모크: 네 제공자 모두 항목 14·설명 14·묶음 4~6, 목록 완성 6.4~11.5초([[benchmarks]]).
- 예비 경로는 바뀌지 않았다: 기본이 `timely` 이고 `ANTHROPIC_API_KEY` 가 있으면 대화 통역(`/api/talk`)만 한도 응답에 Anthropic 직접으로 한 번 더. 다른 엔드포인트에 붙이는 건 비용 결정 사항(절대 규칙 3).
- 예비 경로는 **한도 응답(402·429·한도 문구)일 때만** 탄다. 키가 무효인 401 은 한도 문제가 아니라 예비로 넘어가지 않고 그대로 실패한다(2026-12-16 Timely 키 무효로 분석·챗·통역·아이콘이 모두 401, 그때 Anthropic 키는 정상이었다).
- 제공자가 하나도 없으면 분석·챗·아이콘·통역 API 가 500 과 설정 안내 문구를 돌려준다.

## API 키 교체 (2026-12-16)

키 값은 채팅에 받지 않는다. 사용자가 로컬 `.env` 를 고치고, Vercel 에는 사용자가 직접 `.env` 에서 읽어 넣는다(에이전트 셸에서는 `.env` 읽기가 deny 규칙으로 막혀 있다).

1. 사용자가 `.env` 의 해당 줄(`ANTHROPIC_API_KEY`·`TIMELY_API_KEY` 등)을 고친다.
2. 사용자가 프롬프트에서 `! grep '^<이름>=' .env | cut -d= -f2- | tr -d '\n"' | npx vercel env add <이름> production --force` 를 실행한다(값이 화면·로그에 안 남음). Secret 으로 저장돼 대시보드·`env pull` 로 다시 읽을 수 없고, `vercel env ls` 의 「N d ago」는 덮어써도 바뀌지 않아 교체 여부의 근거가 안 된다. 근거는 CLI 의 `✓ Overrode` 와 재배포 뒤 스모크다.
3. **환경변수는 새 배포부터 반영된다.** 다음 merge 를 기다리거나, 사용자가 허락하면 같은 커밋 재배포(`npx vercel redeploy <현재 프로덕션 배포 URL> --environment production`). 재배포 뒤 두 도메인이 새 배포를 가리키는지 `vercel alias ls` 로 본다.
4. `node scripts/bench/smoke.mjs <주소>`. 실패하면 함수 로그(`npx vercel logs <배포 URL>`, Hobby 는 최근 것만 보관)에서 `[llm] <제공자> <상태>`·`[ocr] …`(실패 또는 `UPSTAGE_API_KEY 없음`. OCR 이 안 되면 이미지 폴백으로 넘어가 결과가 빈약해진다) 를 보고, 같은 실패가 로컬 `pnpm dev` + `smoke.mjs http://localhost:5173` 에서도 나면 키 자체 문제다.
5. Anthropic 예비 키는 스모크가 지나가지 않는다(Timely 가 한도로 거절할 때만 쓰임). 키 자체는 무료 조회 `GET /v1/models` 가 200 인지로 확인한다.

## Redis 연결 경위 (2026-10-20)

- 사용자가 Vercel Storage → Create Database 에서 **Redis Cloud**(Redis Inc.) Free 30MB, Seoul 을 선택. Upstash 가 아니라 REST API 가 없고 `REDIS_URL`(redis://, TCP 13437) 만 생김.
- Edge 는 TCP 불가 → Node 런타임 전환 + `redis`(node-redis 4) 로 접속(`api/_lib/kv.ts`). 접속 실패·미설정 시 캐시·진단은 조용히 건너뛴다.
- Free 플랜은 persistence 없음(재시작 시 비워질 수 있음) — 캐시·진단 용도라 허용. 같이 보기 사본도 정본이 보낸 사람의 브라우저라 허용(비워지면 친구 화면이 「24시간이 지났어요」로 닫히고 다시 공유하면 된다).
- **2026-12-16 저장소 교체**: Vercel 저장소 목록 기준으로 이날 새 Redis(`menulens-redis`, Free 30MB)가 프로젝트에 연결됐고 프로덕션 `REDIS_URL` 이 바뀌었다(옛 저장소는 프로젝트 연결이 없다). 그 전에 만든 로컬 `.env` 의 `REDIS_URL` 은 호스트 이름이 더는 풀리지 않아(2026-12-28 확인) 로컬 서버는 캐시 없이 돈다. 로컬에서 Redis 가 필요한 검증은 `docker run -p 127.0.0.1:6390:6379 redis:7-alpine` 을 띄우고 `REDIS_URL=redis://127.0.0.1:6390` 으로 덮어 쓴다.

## Redis 키·용량 (Free 30MB, `maxmemory-policy noeviction`)

| 키 | 용도 | 보관 |
|---|---|---|
| `menulens:detail:v1:*` | 메뉴 설명 캐시(`api/_lib/cache.ts`). 일→한은 `v1:<이름>`, 그 밖의 방향은 `v1:<src>-<dst>:<이름>`(2026-10-31) | 180일 |
| `menulens:icon:v1:*` | 생성 아이콘 격자(`api/_lib/iconCache.ts`) | 365일 |
| `menulens:debug:*` + `menulens:debug:list` | 진단 저장 최대 10건(사진 포함, 최대 6.5MB) | 7일, 밀려나면 본문도 삭제([[debug-store]]) |
| `menulens:share:v1:<id>` + `:scan:<사진>` + `:img:<사진>` + `:ids` + `:imgs` + `:round` + `:live` | 같이 보기 사본(`api/_lib/shareStore.ts`): 공유 정보(만든 뒤 고쳐 쓰지 않음), 결과 JSON(300KB 까지), 사진 JPEG(앱이 200KB 를 목표로 줄임, 서버 상한 220KB), 결과가 올라온 사진 목록, 사진이 올라온 목록(6장 한도), 차수, 참가자 상태 해시 | 24시간(만료 시각 고정), 「공유 끝내기」면 즉시 삭제 |
| `menulens:share:v1:gone:<id>` | 보낸 사람이 끝낸 표시 | 원래 만료 시각까지 |
| `menulens:share:v1:index` | 열린 공유 색인(정렬 집합 `기기|id` → 만료 시각). 기기당 3개·전체 20개 한도를 센다 | 만료된 항목은 새 공유를 만들 때 걷는다 |

- **같이 보기 용량**(2026-12-28): 공유 하나는 사진 최대 6장 × 200KB 안팎 + 결과 JSON(보통 수십 KB, 상한 300KB)이라 보통 1MB 안쪽이다. 상한까지 채우면 한 공유가 3MB 를 넘고 20개면 Free 30MB 를 넘으므로 개수 한도만으로는 막지 못한다. 그래서 `used_memory` 가 24MB 를 넘으면 새 공유, 사진, 결과 JSON 을 모두 받지 않는다(`storage_full`, 설명·아이콘 캐시가 멈추지 않게). 2026-12-28 프로덕션 사용량은 2.4MB(설명 679건, 아이콘 13건). 같은 날 진단 저장을 다시 켜면서 최대 10건(6.5MB)으로 줄였다. 후보와 문제 신호는 [[debug-store]] §용량 결정.
- **가득 차면 새 쓰기가 조용히 실패한다**(모든 kv 호출이 오류를 삼킴). 2026-10-23 진단 기록 본문이 쌓여 30MB 가 찼고 설명 캐시까지 멈췄던 사례(PR #43). 의심되면 `INFO memory` 의 `used_memory_human` 과 키 접두사별 `MEMORY USAGE` 를 본다(읽기 전용, RESP 는 `scripts/bench/debug_pull.py` 방식).

## 비용

- 호출당 과금은 LLM(제공자별 단가) 뿐. OCR 은 Upstage 키 과금 정책을 따른다. Vercel Hobby·Redis Free 는 무료 범위.
- 대화 통역(2026-10-23 사용자 결정): 음성 인식은 무료 등급만 쓴다. 번역·도우미는 Timely(호출당 과금), 한도 문제일 때만 Anthropic 직접 키(Max 크레딧).
  - **Groq 무료 한도**(응답 헤더 실측, 모델별): 요청 2,000회/일, 오디오 7,200초/시간. 일 오디오 상한(28,800초설)은 헤더에 안 나와 미확인. 10초 미만 요청도 10초로 센다(공식 문서).
  - **Gemini 무료 한도**: 받아쓰기 모델 `gemini-3.5-transcribe` 분당 3회(429 응답 문구 실측). 그 밖의 수치는 AI Studio 에서만 보인다(문서 미기재).
  - 둘 다 안 되면 `/api/stt` 가 503 `stt_unavailable` 과 `retryAfter`(한도라서 다시 될 때까지의 초를 알면, 아니면 null)를 준다. 클라이언트는 시간을 알면 「N분 뒤」, 모르면 「관리자에게 문의」 안내.
- 초대 코드 게이트가 없으면 키가 공개 노출되는 셈이므로 `ACCESS_CODES` 를 비우지 않는다.

## 초대 코드 운용

- 실제 값은 **Vercel 프로덕션 환경변수와 로컬 `.env`(미추적) 두 곳에만** 둔다. 위키·커밋·PR·`CLAUDE.local.md`·대화에 값을 쓰지 않는다. 에이전트는 스모크 때 `.env` 에서 읽어 쓴다(`${ACCESS_CODES%%,*}`, 값은 출력하지 않음) — 값을 기억하거나 사용자에게 매번 물을 필요가 없다.
- 저장소는 공개라 계정명·프로젝트명처럼 저장소에서 보이는 문자열을 그대로 코드로 쓰지 않는다. 2026-10-23 계정명과 같던 코드를 교체(사용자 결정: 친구에게 알려줄 짧은 값으로, 외부인이 저장소를 뒤져 바로 찾지 못하면 충분).
- 바꾸는 법: `.env` 의 `ACCESS_CODES` 를 고친 뒤 그 값을 `printf '%s' "$ACCESS_CODES" | npx vercel env add ACCESS_CODES production --force` 로 넣고(값이 화면·로그에 남지 않게), 다음 merge 배포로 반영. 반영 후 옛 코드가 401 인지, `.env` 값이 200 인지 확인한다. 앱은 열릴 때 저장된 코드를 `/api/auth` 로 확인해 401 이면 게이트 화면을 다시 띄운다(`src/App.tsx`, 2026-10-23 추가. 그 전에는 분석 요청이 거절될 때만 게이트로 갔다).
