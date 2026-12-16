# SNS 로그인 설정 (카카오 · 구글 · 애플 · 네이버)

앱의 로그인 화면에는 **Supabase 대시보드에서 켠 공급자만** 버튼이 보입니다 (`js/data/api.js` 의 `enabledSocialProviders()` 가 공개 설정 `/auth/v1/settings` 를 읽습니다).
그래서 코드는 이미 준비돼 있고, 아래 순서대로 **각 회사 개발자 사이트 + Supabase 대시보드**만 설정하면 됩니다. 네이버만 예외로 코드 한 줄(`NAVER_PROVIDER`)을 바꿔야 합니다.

> 확인한 자료와 기준 시점 (2026-12-16 작성)
> - Supabase 카카오 안내: <https://supabase.com/docs/guides/auth/social-login/auth-kakao> (2026-12-13 읽음)
> - Supabase 구글 안내: <https://supabase.com/docs/guides/auth/social-login/auth-google> (2026-12-16 읽음)
> - Supabase 애플 안내: <https://supabase.com/docs/guides/auth/social-login/auth-apple> (2026-12-16 읽음)
> - Supabase 사용자 지정 OAuth 공급자: <https://supabase.com/docs/guides/auth/custom-oauth-providers> (2026-12-15 읽음)
> - 네이버 개발자 센터 등록 순서: Logto 의 네이버 연동 안내 <https://docs.logto.io/integrations/naver> 를 참고 (네이버 공식 문서는 이번에 직접 열어 보지 못함)
> - 네이버 주소(authorize · token · 사용자 정보)와 응답 모양: Auth.js 네이버 공급자 코드 <https://cdn.jsdelivr.net/npm/@auth/core@0.34.3/src/providers/naver.ts>
>
> 메뉴 이름은 회사들이 자주 바꿉니다. 안내대로 메뉴가 안 보이면 지금 보이는 화면 이름을 기준으로 다시 찾아야 합니다.

## 모든 공급자에 공통

1. **콜백 주소(Callback URL)** — 각 회사 개발자 사이트에 등록할 주소는 앱 주소가 아니라 **Supabase 주소**입니다.
   `https://<프로젝트-ref>.supabase.co/auth/v1/callback`
   (`<프로젝트-ref>` 는 `api.js` 의 `SUPABASE_URL` 에 들어 있는 값. 대시보드의 공급자 설정 칸에도 복사 버튼이 있습니다.)
2. **돌아올 앱 주소 허용** — 앱은 로그인 뒤 지금 열린 주소(`https://woong2-rice.github.io/Travel-log/`)로 돌아오게 요청합니다(`redirectTo`).
   Supabase 대시보드 › Authentication › URL Configuration 에서
   - Site URL: `https://woong2-rice.github.io/Travel-log/`
   - Redirect URLs: 같은 주소를 추가 (로컬에서 시험하려면 `http://localhost:3000/` 처럼 쓰는 주소도 추가)
   허용 목록에 없으면 Supabase 가 `redirectTo` 를 무시하고 Site URL 로 보냅니다.
3. 앱은 PKCE 방식(`flowType: 'pkce'`)이라 돌아오면 주소에 `?code=` 만 잠깐 붙고, `supabase-js` 가 알아서 세션으로 바꿉니다. 따로 할 일은 없습니다.
4. **이메일이 없을 수 있음** — 카카오(비즈 앱이 아니면)처럼 이메일을 주지 않는 공급자는 설정 › 계정에 "카카오 계정으로 로그인함" 처럼 보입니다 (`SettingsView.js`).
   휴면 계정 안내 메일은 이메일이 있어야 보낼 수 있으니, 이메일 없는 계정의 처리 방식은 `docs/questions.md` 를 보세요.

## 카카오

카카오 디벨로퍼스(developers.kakao.com):
1. **앱 › 앱 만들기** 로 앱을 만듭니다.
2. **앱 설정 › 앱 › 플랫폼 키** 에서 **REST API 키**를 복사합니다 → Supabase 의 Client ID.
3. 같은 REST API 키 화면의 **카카오 로그인 리다이렉트 URI** 에 위 콜백 주소를 넣고 저장.
4. 같은 화면에서 **카카오 로그인 Client Secret** 을 켜고 코드를 복사합니다 → Supabase 의 Client Secret.
5. **제품 설정 › 카카오 로그인 › 일반** 에서 상태를 ON.
6. **제품 설정 › 카카오 로그인 › 동의항목** 에서 `profile_nickname`, `profile_image` 사용. `account_email` 은 비즈 앱(앱 설정 › 앱 › 일반 › 비즈니스 정보)일 때만 고를 수 있습니다.

Supabase 대시보드:
7. **Authentication › Sign In / Providers › Kakao** 를 켜고 Client ID · Client Secret 입력.
8. 이메일 동의항목을 안 받았으면 **Allow users without an email** 을 켭니다.

## 구글

Google Cloud 콘솔의 Google Auth Platform:
1. **Branding**: 앱 이름 · 로고 (검수는 선택, 며칠 걸릴 수 있음).
2. **Audience**: 로그인할 수 있는 사용자 범위.
3. **Data Access**: `openid` 를 직접 추가 (`userinfo.email`, `userinfo.profile` 은 기본으로 들어감).
4. **Clients**: 종류 **웹 애플리케이션**으로 OAuth 클라이언트를 만들고
   - 승인된 자바스크립트 원본: `https://woong2-rice.github.io`
   - 승인된 리디렉션 URI: 위 Supabase 콜백 주소
   - Client ID · Client Secret 저장

Supabase 대시보드:
5. **Authentication › Sign In / Providers › Google** 를 켜고 Client ID · Client Secret 입력.

## 애플

애플 개발자 계정이 필요합니다 (유료 멤버십이 필요한지는 Supabase 문서에 없어 애플 약관을 직접 확인해야 함 — 이 부분은 최신 여부를 확인하지 못했다).
1. 오른쪽 위 계정 메뉴에서 **Team ID**(10자리) 확인.
2. **Identifiers** 에서 App ID 를 만들고 **Sign in with Apple** 기능을 켬.
3. **Identifiers** 에서 Services ID(예: `...travel-log.web`)를 만들어 위 App ID 에 연결하고 Website URLs 에
   - Domain: `<프로젝트-ref>.supabase.co`
   - Return URL: 위 Supabase 콜백 주소
4. **Keys** 에서 Sign in with Apple 키를 만들고 `.p8` 파일을 받습니다 (다시 받을 수 없으니 안전한 곳에 보관).
5. Supabase 문서의 생성 도구로 `.p8` 에서 **Client Secret(JWT)** 을 만듭니다 (사파리에서는 도구가 안 됨).
   **이 값은 약 6개월마다 다시 만들어 넣어야 합니다.** 잊으면 애플 로그인이 갑자기 실패합니다 → 달력에 알림을 걸어 두기를 권장.

Supabase 대시보드:
6. **Authentication › Sign In / Providers › Apple** 를 켜고, Client IDs 칸 맨 앞에 Services ID, Secret Key 칸에 만든 JWT 입력.
7. 애플은 이름을 첫 로그인 때 한 번만 주고, 이 웹 방식(`signInWithOAuth`)으로는 받을 수 없습니다. 앱은 이름을 쓰지 않으니 문제는 없습니다.

## 네이버 (사용자 지정 OAuth 공급자)

네이버는 Supabase 기본 목록에 없어서 **사용자 지정 OAuth 공급자**로 만듭니다. 무료 플랜은 사용자 지정 공급자를 3개까지 만들 수 있습니다.

네이버 개발자 센터(developers.naver.com):
1. **Application › 애플리케이션 등록**.
2. 사용 API: **네이버 로그인**. 제공 정보: 이메일 주소(필수), 별명 · 프로필 사진(선택).
3. 로그인 오픈 API 서비스 환경: **PC 웹**, **모바일 웹** 둘 다 추가하고
   - 서비스 URL: `https://woong2-rice.github.io`
   - Callback URL: Supabase 에서 공급자를 만들 때 보이는 Callback URL (아래 5번에서 복사)
4. **애플리케이션 정보** 에서 Client ID · Client Secret 복사.
   개발 중 상태에서는 **멤버 관리**에 등록한 사람만 로그인됩니다. 모두가 쓰려면 **API 설정 › 애플리케이션 개발 상태** 에서 검수를 요청합니다.

Supabase 대시보드:
5. **Authentication › Sign In / Providers › New Provider › Manual configuration**
   - Identifier: `custom:naver`
   - 종류: OAuth2
   - Authorization URL: `https://nid.naver.com/oauth2.0/authorize`
   - Token URL: `https://nid.naver.com/oauth2.0/token`
   - UserInfo URL: `https://openapi.naver.com/v1/nid/me`
   - Client ID · Client Secret: 4번 값
   - 화면에 보이는 **Callback URL** 을 복사해 3번의 네이버 Callback URL 에 넣기

코드:
6. `js/data/api.js` 의 `export const NAVER_PROVIDER = '';` 를 `'custom:naver'` 로 바꾸면 로그인 화면에 네이버 버튼이 나타납니다.

**주의 (시험해 봐야 함)** — 네이버의 사용자 정보는 `{ resultcode, message, response: { id, email, nickname, … } }` 처럼 `response` 안에 한 번 더 들어 있습니다.
Supabase 사용자 지정 공급자 문서에는 이렇게 한 겹 안에 든 값을 어떻게 읽는지 나와 있지 않습니다 (2026-12-15 기준).
그래서 위대로 설정해도 "이메일이 없다"며 로그인이 실패할 수 있습니다. 멤버 관리에 본인만 등록한 상태에서 먼저 시험하고,
실패하면 Supabase 지원에 문의하거나 다른 방법(예: 중간에서 응답 모양을 바꿔 주는 Edge Function)을 따로 정해야 합니다.

## 다 하고 나서 확인

- 로그아웃 상태에서 앱을 새로 열어 로그인 화면에 켠 공급자 버튼이 보이는지 (설정 결과는 앱을 다시 열어야 반영됩니다. 앱이 한 번 받은 목록을 기억함).
- 버튼 → 회사 로그인 화면 → 앱으로 돌아와 지도 화면이 열리는지.
- 설정 › 계정에 계정 이름이 제대로 보이는지.
