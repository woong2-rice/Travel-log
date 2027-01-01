# Travel Log · 여행 기록장

"다녀온 곳을 칠하고, 내 여행 인생을 결산한다."
시/군/구 · 세계 지도 위에 다녀온 곳을 칠하고, 연표와 결산으로 돌아보는 PWA.
빌드 도구 없는 바닐라 JS(ES 모듈) + CSS. 데이터는 **Supabase**, 로그인은 **이메일 8자리 코드(OTP)**.

화면: 지도(국내/해외) · 기록(연표·업적) · 비행 · 결산 · 수첩 — 하단 탭, 해시 라우팅(`#map` `#timeline` `#flights` `#analytics` `#notebook`). 설정(`#settings`)은 수첩의 톱니바퀴로 들어가고, 업적(`#achievements`)은 기록 탭 안에, 개인정보 처리방침(`#privacy`)은 설정과 로그인 시트에 있다.
로그인 전이거나 서버에 닿지 않으면 `js/data/sample.js`의 예시 기록으로 열린다. 처음에는 예시 지도 위에 작은 로그인 안내만 뜨고, 기록을 남기려 할 때 로그인 칸이 열린다 (`components/AuthGate.js`).
가로로 넓은 화면(태블릿 가로 · 폴더블 가로 · PC)은 지도 + 옆 패널, 그 밖은 지도 위 · 시트 아래 (`js/lib/layout.js` 한 곳에서 정한다).

## 2026-12 업데이트 (v3)
- **디자인 v3**: 카드 테두리 → 흰 면 + 옅은 그림자, 둥근 모서리(20/12), 떠 있는 알약 탭 바, 제목 30px·800.
  지도 경계는 바탕색 선 — 바닷가는 바탕에 묻히고 땅 사이만 틈처럼 보인다. 시·군·구(해외는 주·현)는 가늘게(`--line-thin`), 시·도 · 국경은 굵게(`--line-thick`, 해안선 제외). 1회 방문 칠하기 58%부터.
- **굵은 경계** `data/kr-sido.json`(시·도) · `data/world-borders.json`(국경)은 `scripts/build-borders.py` 로 만든다 — 맞닿은 경계만 남기고 해안선은 뺀다 (지도 데이터를 다시 만들면 같이 다시 돌린다).
- **여행지 테마 6개**(벚꽃 · 제주 바다 · 도리이 · 감귤 · 라벤더 · 말차): 칠하는 색 + 바탕 · 땅도 살짝 물든다 (`tokens.css` 의 `html[data-accent]`).
- **강조색 규칙**: 설정 > 지도 > '중요한 버튼 색'. 기본은 칠하는 색(`html[data-cta="accent"]`), '검정'을 고르면 예전처럼 근흑색. 해당 버튼은 `.btn--cta`.
- **수첩 탭** (`js/views/NotebookView.js`): 사진으로 다녀온 곳 찾기 · 환율(`js/data/fx.js`, Frankfurter 공개 API, 6시간 캐시) · 여행 꿀팁(`js/data/travelTips.js`, 공식 자료로 확인한 번호만).
- **사진으로 다녀온 곳 찾기** (`components/PhotoImport.js`, `data/photoLocate.js`, `lib/exif.js`): 사진은 올리지 않고 이 기기에서 위치 · 날짜만 읽어
  지역 · 날짜별 후보를 보여 준 뒤 고른 것만 기록으로 저장한다 → Supabase 저장 공간을 쓰지 않는다.
  안드로이드는 갤러리로 고른 사진의 위치를 지우므로 '파일 앱에서 고르기'를 함께 둔다. 테스트: `node --test tests/photoLocate.test.mjs`
- **SNS 로그인**: Supabase 에서 켠 공급자(카카오 · 구글 · 애플)만 버튼이 보인다 (`/auth/v1/settings` 로 확인). 네이버는 붙이지 않음, 웅이 원하면 다시 (`api.js` 의 `NAVER_PROVIDER` 가 비어 있어 버튼이 보이지 않는다).
  설정 방법: `docs/SNS-로그인-설정.md`

- **탑승권 사진으로 비행 채우기** (`lib/barcode.js`, `data/boardingPass.js`, `data/boardingPassImport.js`): 비행 추가 시트 맨 위 '카메라로 찍기 · 사진 고르기'.
  ZXing(jsdelivr `+esm`, 아이폰 · 안드로이드 같은 코드)으로 바코드(PDF417 · Aztec)를 이 기기에서 읽어 날짜 · 공항 · 편명 · 좌석을 채운다.
  애플 지갑 탑승권 파일(`.pkpass` · 여러 장 묶음 `.pkpasses`)도 고를 수 있다 (`lib/pkpass.js`): 파일 안 `pass.json` 의 바코드 글자를 바로 읽어서 ZXing 없이 오프라인에서도 된다.
  구간이 여럿이면 미리보기에서 골라 저장. **승객 이름 · 예약번호는 화면에 본인 확인용으로만 보여 주고 저장 · 전송하지 않는다.** 좌석 등급과 연도는 추정이라 확인을 받는다.
- **업적 '기장이 되는 길'**: 탄 비행시간 40 · 250 · 1,500시간 (미국 FAA 자가용 · 사업용 · 운송용 조종사 자격 기준, `data/flightFacts.js` 에 출처).
- **다른 이동수단** (`data/journeys.js`, `components/JourneySheet.js`): 기차 · 버스 · 자동차 · 배. 비행 화면의 '다른 이동' 탭에서 따로 보고 센다
  (비행 통계 · 업적에는 섞지 않는다). 역 · 터미널 · 항구는 자유 입력 + 전에 적은 장소 후보. 테이블은 `supabase/journeys.sql` 로 만든다.

- **결산 공유 카드 5종** (`lib/recapCard.js`, `components/RecapShare.js`): 국내 지도 · 세계 지도 · 올해 결산 · 전체 결산 · 여행 영수증(`data/receipt.js`)을 이 기기에서 1080×1350 PNG 로 그린다.
  **사진 · 비용 · 동행 · 메모 · 이메일은 넣지 않는다** (사진은 비공개 저장 공간). 올해 여행이 아직 없으면 가장 최근 해로 만든다. 테스트: `node --test tests/recapCard.test.mjs`
  바탕 그림(`img/postcards/`)이 들어오면 여섯 번째로 **계절 엽서**(`data/postcards.js`)가 나온다. 사진은 사용자가 그때마다 켰을 때만 한 장 얹는다. 그림은 `python3 scripts/import-postcards.py 폴더` 로 넣는다.
- **도장** (`data/stamps.js`, `components/Stamps.js`, 그림 `img/stamps/`): 다녀온 도시에 찍힌다. 저장하지 않고 기록에서 그때그때 계산한다. 도시와 지역을 잇는 표는 `js/data/stampTable.js`(`node scripts/build-stamp-table.mjs` 가 만든다), 그림이 들어온 도시는 `js/data/stampFiles.js`. 새 도장은 `python3 scripts/import-stamps.py 폴더` 로 넣는다 (Pillow 필요, `--dry` 는 검사만). 기록이 없는 화면의 그림은 `components/EmptyArt.js` 와 `img/empty/`.
- **기록할 때 질문 한 줄** (`data/regionPrompts.js`): 국내는 시·군·구 256곳, 해외는 도시 120곳(`docs/해외-도시-질문.md`). 원본 표는 `data/research/`, 앱이 읽는 파일은 `node scripts/build-region-prompts.mjs` 로 만든다.

## 구조
```
./
  index.html
  styles/
    tokens.css     색·글꼴·크기·간격 변수 (세이지 10단계 알파 포함) — 디자인 수정은 여기서
    base.css       리셋, 숫자 글꼴(.num), 버튼·입력·세그먼트 공용 컨트롤
    shell.css      하단 탭 바, 화면 머리, 태그, 접힘 섹션, 토스트, 지역 실루엣
    map.css 지도 / sheet.css 바텀 시트·기록 폼 / timeline.css 연표 / achievements.css 업적
    flights.css 비행·다른 이동 / analytics.css 결산 / notebook.css 수첩 / settings.css 설정·처리방침
  js/
    main.js        시작 + 해시 라우터
    lib/           화면과 상관없는 도구
      dom · format · layout · theme · panzoom · image · listKeys(후보를 화살표로 고르기) · retry
      exif · barcode · pkpass · csv(읽기) · recapCard · flightCard(공유 그림) · feedback-widget
    data/          상태와 계산
      api.js                Supabase 연결 · 로그인 · 저장 (표는 supabase/*.sql)
      store.js              상태 + 저장/삭제 action + 모든 집계 selector
      maps.js               지도 데이터 로딩 (세계 지도는 밀러 원통 도법으로 다시 투영)
      regions · regionSearch · regionPrompts · stamps · receipt · sample · home
      achievements · achievementMeasures · achievementSync   업적 판정 · 저장
      flightData · flightFacts · flightCsv · airlineLogos · boardingPass · boardingPassImport · journeys
      photos · signedUrls · photoLocate · photoCoverage      사진 (비공개 주소, 위치 읽기)
      csvImport.js          CSV → 기록 (지역 이름/ID 찾기, 중복·오류 행 골라내기, 미리보기 후 저장)
      fx · travelTips       수첩의 환율 · 여행 꿀팁
    components/    지도(MapCanvas) · 시트(BottomSheet, RegionSheet, FlightSheet, JourneySheet) · 기록 폼(EntryForm, TripFlights)
                   로그인(AuthGate, LoginForm) · 사진(PhotoSlider, PhotoImport, PrivateImage) · 공유(RecapShare) · Stamps · EmptyArt · controls
    views/         MapView · TimelineView · AchievementsView · FlightsView · AnalyticsView · NotebookView · SettingsView · PrivacyView
    charts/        charts.js (연도 막대, 비용 100% 막대+범례 표, 순위 목록, 시·도 진행 막대)
  data/
    kr-map.json · kr-map.meta.json   국내 시·군·구 (scripts/build-kr-map.mjs 로 생성) + 기준일·출처
    kr-legacy-ids.json               행정구역 개편으로 없어진 옛 지역 id → 새 id (기록 자동 이전)
    kr-sido.json · world-borders.json   굵은 경계 (scripts/build-borders.py)
    world-map.json · world-outlines.json   세계 지도
    region-prompts.json · city-prompts.json   질문 한 줄 (원본 표는 data/research/)
    achievements.json · country_groups.json   업적 (추가하는 법: docs/업적-추가하는-법.md)
    airports.json · airlines.json · airline-logos.json   비행
  img/                 도장 · 빈 화면 그림
  supabase/*.sql       테이블 · RLS · 저장 함수 (실행 순서는 아래 'Supabase 설정')
  supabase/functions/delete-account/  회원 탈퇴 Edge Function
  scripts/             지도 · 공항 · 질문 파일 만들기, 행정구역 점검, 휴면 계정 정리(GitHub Actions 가 매일 실행)
  tests/               node --test tests/*.test.mjs
  docs/                진행 기록(progress.md) · 질문(questions.md) · 설정과 점검 방법
  manifest.json · sw.js · favicon.svg · icon/   PWA
```

## 규칙 (디자인 스킬에서)
- 색은 데이터에만: 칠하는 색(기본 세이지, 설정에서 변경)은 칠한 지역·올해 막대·진행 막대에만. 버튼은 근흑색.
- 테마는 `--accent-rgb` 하나를 바꾼다. 이전 버전에서 고른 테마(travel-app-theme)를 그대로 이어받는다.
- 숫자는 Newsreader + 고정폭 숫자(`.num`), 한글은 Pretendard.
- 합계는 항상 store.js selector에서 계산(화면마다 따로 세지 않음).
- 움직임은 사용자의 동작에 답할 때만(시트 열기, 접힘, 토스트).

## PWA

- `sw.js` 가 앱 셸(HTML/CSS/JS/아이콘/지도 JSON)을 캐시해 **오프라인에서도 지도가 열립니다**.
  폰트·`supabase-js` CDN 은 stale-while-revalidate, Supabase 인증·데이터 요청은 캐시하지 않고 항상 네트워크로 보냅니다.
- 설치: 크롬 주소창의 설치 아이콘 / iOS 사파리 "홈 화면에 추가".
- 앱 파일을 고치면 `sw.js` 의 `VERSION` 상수를 올려 캐시를 무효화하고, 새 JS · CSS 파일은 `SHELL_ASSETS` 에도 넣으세요 (빠지면 `tests/shell.test.mjs` 가 알려 줍니다).
- HTTPS(또는 `localhost`)에서만 서비스워커가 동작합니다.

## 데이터 저장 방식

`entries` 테이블에 **기록 하나당 한 행**을 저장합니다. 기록 추가는 `insert`,
삭제는 `delete`, "다녀왔어요로 변경" 은 `update` 로 **그 행 하나만** 건드립니다.

사진은 base64 로 넣지 않고, 클라이언트에서 긴 변 1080px·JPEG 로 압축한 뒤
`trip-photos` Storage 버킷(비공개)에 `<user_id>/<uuid>.jpg` 로 업로드하고,
어느 파일인지 알려 주는 주소만 `photo_url` 컬럼에 저장합니다. 이 주소로는 사진이 열리지 않고,
화면에 보여줄 때 본인 권한으로 1시간짜리 임시 주소를 만듭니다 (`js/data/signedUrls.js`).
기록을 지우면 연결된 사진 파일도 Storage 에서 삭제합니다.

## Supabase 설정 (최초 1회)

새 Supabase 프로젝트에 처음부터 만든다면 아래 순서대로. 모든 SQL 은 대시보드 › SQL Editor 에 붙여넣어 실행하고, 대부분 여러 번 실행해도 안전하다.
연결 값은 `js/data/api.js` 맨 위의 `SUPABASE_URL` / `SUPABASE_ANON_KEY` (의견 보내기 버튼 `js/lib/feedback-widget.js` 에도 같은 URL).
이 키는 publishable(anon) 키라 클라이언트에 공개돼도 된다. 보안은 RLS 로 건다. `service_role` 키는 앱 코드에 절대 넣지 않는다.

### 1. 테이블 · 접근 규칙 (SQL)

| 순서 | 파일 | 무엇 |
|---|---|---|
| 1 | `supabase/schema.sql` | 기록(`entries`) + RLS + `trip-photos` 버킷 정책 (버킷은 2번에서 먼저 만들어 둔다) |
| 2 | `supabase/trip_regions.sql` | 여행 하나에 여러 지역 (`trip_regions`) + 저장 함수 |
| 3 | `supabase/trip_region_photos.sql` | 지역마다 사진 칸 + 저장 함수 갱신 (2 다음에) |
| 4 | `supabase/region_covers.sql` | 지역 대표 사진 (사진 지도) |
| 5 | `supabase/flights.sql` | 비행 기록 (`flights`) |
| 6 | `supabase/journeys.sql` | 다른 이동수단 (`journeys`, 기차 · 버스 · 자동차 · 배) |
| 7 | `supabase/user_achievements.sql` | 업적 달성 기록 |
| 8 | `supabase/inactive-accounts.sql` | 마지막 접속 기록 (휴면 계정 정리, 아래 '휴면 계정 정리' 참고) |

- `trip_regions_migrate.sql` · `trip_regions_rollback.sql` 은 2026-12 에 '기록 1건 = 지역 1곳' 이던 옛 데이터를 옮길 때 한 번 쓴 것이다. 새 프로젝트에서는 실행하지 않는다.
- `private_photos.sql` 은 공개로 만들었던 사진 버킷을 비공개로 바꿀 때 쓴 것이다. 새 프로젝트는 `schema.sql` 에 같은 정책이 들어 있어 따로 실행하지 않아도 된다.
- 표가 없을 때 앱은 대부분 그 기능만 비어 보이고 열리기는 한다 (예: `journeys.sql` 전에는 '다른 이동' 탭이 비고, 저장하면 오류).

### 2. 사진 저장 공간 (Storage)

대시보드 › Storage 에서 `trip-photos` 버킷을 **비공개**(Public 끄기)로 만든 뒤, `schema.sql` 아래쪽의 `storage.objects` 정책을 실행한다.
사진 원본은 `<user_id>/<uuid>.jpg`, 지도용 썸네일은 `<user_id>/thumbs/<uuid>.webp` 로 저장된다.

### 3. 로그인

1. **이메일 코드** — Authentication › Providers › Email 켜기 (기본 켜짐).
   Authentication › Email Templates › "Magic Link" 본문에 `{{ .Token }}` 를 넣어 8자리 코드가 메일에 보이게 한다 (기본 템플릿은 링크만 있음).
   코드 길이는 Authentication › Email 설정의 "Email OTP Length".
2. **주소** — Authentication › URL Configuration
   - Site URL: `https://travel-log-1ze.pages.dev/`
   - Redirect URLs: 같은 주소 (SNS 로그인이 돌아올 곳. 로컬 시험 주소도 필요하면 추가)
   - 서비스 주소는 `https://travel-log-1ze.pages.dev/` 하나다 (2026-12-16 웅님 확인).
3. **SNS 로그인(선택)** — 카카오 · 구글 · 애플 (네이버는 붙이지 않음): `docs/SNS-로그인-설정.md`

### 4. 회원 탈퇴 (Edge Function)

설정 › 회원 탈퇴는 Edge Function `delete-account` 를 부른다 (`supabase/functions/delete-account/index.ts`).
Supabase CLI 로 `supabase functions deploy delete-account` 해서 올린다. 관리자 키는 Supabase 가 함수 안에서만 넣어 주므로 따로 넣을 값이 없다.

### 5. GitHub Actions (선택)

- `supabase-keep-alive.yml`: 무료 프로젝트가 7일 동안 요청이 없어 멈추지 않게 3일마다 가볍게 읽는다 → Secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
- `inactive-accounts.yml`: 휴면 계정 정리 → 아래 '휴면 계정 정리'.

## 실행

`fetch` 를 쓰므로 로컬 서버가 필요합니다.

```
npx serve .
```

검사: `node --test tests/*.test.mjs` (Node 22 이상, 설치할 것 없음. 바코드 사진 검사 2개는 `@zxing/library` 가 없으면 건너뜁니다)

## CSV 가져오기 · 내보내기

- 설정 › 기록 내보내기: 모든 기록을 CSV로 받는다. 마지막 열 `지역ID` 덕분에 다시 올릴 때 이름이 같은 지역(중구 등)도 정확히 찾는다.
- 설정 › 기록 가져오기: CSV를 고르면 바로 저장하지 않고 '새로 추가 / 이미 있음 / 확인 필요'를 먼저 보여준다. 확인을 누르면 저장.
  - 열 이름: 시작일, 종료일, 구분(국내/해외), 상태, 지역, 동행, 세부장소, 메모, 항공료, 숙박비, 교통비, 식비, 기타비용, (선택) 지역ID
  - 날짜는 `2025-05-03`, `2025.5.3`, `2025/05/03` 모두 가능. 엑셀에서 저장한 CP949 파일도 읽는다.
  - 같은 이름이 여러 곳인 지역은 `부산 중구`처럼 시·도를 붙이거나 지역ID 열을 넣는다.
  - 같은 지역·상태·날짜의 기록이 이미 있으면 건너뛴다 (같은 파일을 두 번 올려도 두 번 생기지 않음).
  - 사진은 CSV에 담기지 않는다.

## 휴면 계정 정리

정책: **1년 동안 접속이 없으면 안내 메일 → 메일 보낸 날부터 6개월 안에 접속이 없으면 계정·기록·사진 삭제.**
앱을 한 번 열기만 해도 삭제 예정이 풀린다. (설정 › 계정에도 같은 안내가 보인다)

'접속'은 앱을 연 때(12시간에 한 번 `touch_activity()` 기록), 마지막 로그인, 가입일 중 가장 늦은 때.

### 처음 한 번 설정
1. **SQL** — Supabase 대시보드 › SQL Editor 에서 `supabase/inactive-accounts.sql` 실행.
2. **메일 계정** — 보내는 메일 주소의 SMTP 정보를 준비한다. 예) Gmail: 2단계 인증을 켠 뒤 '앱 비밀번호'를 만들어 쓴다.
3. **GitHub Secrets** — 저장소 Settings › Secrets and variables › Actions › New repository secret

   | 이름 | 값 |
   |------|----|
   | `SUPABASE_URL` | (keep-alive 용으로 이미 있음) |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase › Project Settings › API › `service_role` 키 — **앱 코드에 절대 넣지 말 것** |
   | `SMTP_HOST` / `SMTP_PORT` | Gmail 이면 `smtp.gmail.com` / `465` |
   | `SMTP_USER` / `SMTP_PASS` | 보내는 메일 주소 / 앱 비밀번호 |
   | `MAIL_FROM` | `여행 기록장 <보내는주소@gmail.com>` |
   | `APP_URL` | `https://travel-log-1ze.pages.dev/` |

4. **연습 실행** — Actions › Inactive accounts › Run workflow (dry_run 체크된 채로). 로그에 누구에게 메일을 보내고 누구를 지울지만 나온다.
5. 이후로는 매일 새벽 3:41(한국시간)에 자동으로 실제 실행된다.

메모: 2023년 개인정보보호법 개정으로 '1년 미이용 시 파기' 의무(유효기간제)는 없어졌다. 이 정리는 서비스의 자체 정책이고, 앱 안 개인정보 처리방침(`#privacy`)에도 같은 내용이 적혀 있다. 기간을 바꾸면 두 곳을 함께 고친다.

## 국내 지도 갱신 (행정구역 개편)

국내 지도는 [vuski/admdongkor](https://github.com/vuski/admdongkor) 의 행정동 경계(통계청 SGIS, 공공누리 제1유형 → CC BY 4.0)를
시·군·구로 합쳐 만듭니다. 새 버전(`verYYYYMMDD`)이 나오면:

```bash
git clone --depth 1 https://github.com/vuski/admdongkor /tmp/admdongkor
npm install --no-save mapshaper@0.6.102
git checkout data/kr-map.json && rm -f data/kr-legacy-ids.json data/kr-map.meta.json   # 이전 지도를 기준으로 옛 id 대응표를 만든다
node scripts/build-kr-map.mjs /tmp/admdongkor/verYYYYMMDD/HangJeongDong_verYYYYMMDD.geojson
```

- 없어진 지역이 있으면 스크립트가 멈추고 알려 줍니다 → `scripts/build-kr-map.mjs` 의 `MANUAL` 에 새 지역을 적어 주세요.
  둘로 나뉜 곳은 동네 이름(세부장소·메모)으로 나눠 옮기고, 못 찾으면 기본값으로 옮깁니다.
- 앱은 기록을 불러올 때 옛 id 를 새 id 로 바꾸고 서버에도 한 번 고쳐 씁니다.
- `sw.js` 의 `VERSION` 을 올리세요.
- 정기 점검: 매년 1월 · 7월에 국내 행정구역(시·군·구)과 세계 나라 단위 변화를 확인합니다. 순서와 기록표: `docs/행정구역-점검.md`
  새 자료가 있는지는 `node scripts/check-kr-map-update.mjs` 로 확인합니다 (읽기만 함).

국내 지도 출처: 통계청 SGIS 행정동 경계, 가공 vuski/admdongkor (CC BY 4.0).
