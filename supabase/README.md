# Supabase 설정

1. [Supabase](https://supabase.com)에서 프로젝트를 만듭니다.
2. Project Settings → API에서 Project URL과 anon public 키를 복사합니다.
3. 프로젝트 루트에 `.env` 파일을 만들고 아래를 채웁니다.

```
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY
SESSION_SERVER_SECRET=긴_무작위_문자열
```

4. SQL Editor에서 `migrations/`의 SQL 파일을 이름 순서대로 모두 실행합니다.
5. 개발 서버를 다시 시작합니다. `npm run dev`
6. 관리자 계정은 웹에서 만들 수 없습니다. `register-admin.sql`의 학번, 이름, 비밀번호를 바꿔 SQL Editor에서 실행합니다. 실제 비밀번호는 파일에 저장하지 마세요.

서비스 역할 키는 프론트엔드나 `.env`의 `VITE_` 변수에 넣지 마세요.

`SESSION_SERVER_SECRET`은 `private.auth_secrets`의 `session_server_secret` 값과 같아야 합니다. `VITE_`를 붙이면 브라우저에 노출되므로 붙이지 마세요.

로그인과 항공편 요청은 `server/api.ts`를 거칩니다. 배포할 때는 웹사이트와 같은 도메인의 `/api/*`에서 이 파일을 실행해야 합니다.
