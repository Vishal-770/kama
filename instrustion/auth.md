# Kama frontend authentication guide

This guide covers the existing FastAPI API and the work needed in the
[React, TypeScript and Tauri app](../mobile-app/). The backend is implemented.
The frontend currently goes straight from onboarding to Home using
`hasStarted` in [App.tsx](../mobile-app/src/App.tsx). Only show Home after
`GET /auth/me` returns a profile.

## 1. Connect the app locally

1. From the repository root run `make setup`. It starts PostgreSQL, applies
   migrations and generates a private signing key if missing.
2. For browser development, set `WEB_ORIGIN=http://localhost:1420` in the
   **root** `.env`. The current default is `http://localhost:8000`, but
   [Vite](../mobile-app/vite.config.ts) serves the UI on port 1420. The API
   allows one configured frontend origin. Match scheme, host and port exactly,
   with no trailing slash. Restart the API after changing it.
3. Run `make dev`. Check [health](http://localhost:8000/health) and
   [Swagger UI](http://localhost:8000/docs).
4. Set `VITE_API_URL=http://localhost:8000` in `mobile-app/.env.local`.
   Only public configuration belongs in Vite. Keep `JWT_SECRET`, database
   credentials and the root environment file out of the client.
5. In a second terminal run `cd mobile-app && pnpm install && pnpm dev`.
   Open `http://localhost:1420` for the browser flow.

Use the same hostname on both sides. Mixing `localhost` and `127.0.0.1`
can break cookies. Use HTTPS for deployed clients and keep the browser UI
and API on the same site. On a physical phone, localhost points to the
phone. Use an API URL reachable from the device over HTTPS.

## 2. What the backend does

- Registration lowercases usernames and emails, hashes passwords with
  Argon2id and creates a user. Registration does not create a login session.
- Login accepts username or email. Each login creates a PostgreSQL
  `sessions` row with a UUID, owner, client type, user agent, IP, expiry
  and revocation flag. A login on another device creates a separate session.
- The API signs an HS256 access JWT valid for 900 seconds. The claims include
  `sub` (username), `sid` (session UUID), `iat`, `exp`, `iss` and `aud`.
  Every protected request checks the JWT and its live database session.
  Revocation takes effect on the next request, even before JWT expiry.
- Refresh tokens are opaque random strings. The server stores SHA-256 digests
  and consumption history in `refresh_tokens`. Each successful refresh
  consumes one token and issues a replacement. Reusing a consumed token
  revokes that entire device session. The original seven-day deadline stays
  fixed across refreshes.
- Changing the password verifies the current password, updates the hash and
  change timestamp, then revokes every session. Login is required again.
- Email verification, forgot-password recovery, MFA, biometric authentication
  and social sign-in have no backend endpoints yet. Avoid presenting those
  actions as working features.

See the [controllers](../backend/app/controllers/auth.py),
[request and response schemas](../backend/app/views/auth.py),
[security helpers](../backend/app/core/security.py) and
[session checks](../backend/app/dependencies/auth.py).

## 3. Choose the transport

Choose once per runtime. Opening the Vite site in a browser uses the web
flow, even when the layout looks like a phone. The packaged Tauri client
should use the mobile flow. Keep that choice consistent for the whole session.

| Behavior | Browser | Packaged Tauri app |
| --- | --- | --- |
| Login and refresh header | `X-Client-Type: web` | `X-Client-Type: mobile` |
| Access token | Memory only | Memory only |
| Refresh token delivery | Browser-managed cookie | JSON field `refresh_token` |
| Refresh storage | `__Host-kama_refresh` cookie | OS-backed secure storage |
| Refresh request | No body, include cookies | JSON with the latest refresh token |
| Logout | Include cookies so the API can clear them | Delete the stored token |

**Browser.** Use `credentials: "include"` for API requests. The cookie is
Secure, HttpOnly, SameSite=Strict and scoped to path `/`. JavaScript cannot
read it. Do not infer signed-in state from cookie visibility. Use refresh
and then `/auth/me` on a cold start. The custom client header and allowed
origin are required for cross-origin browser login and refresh.

**Tauri.** The current project has no secure token store configured. Before
shipping, add a native secure-storage adapter using iOS Keychain or
Android Keystore-backed encryption. Prefer handling login, refresh and
credential deletion inside narrowly scoped Tauri commands. Return only the
access token and expiry to React. Restrict native network requests to the
configured API. If using WebView fetch, check its actual Origin against
`WEB_ORIGIN`. Setting the mobile header does not bypass CORS or origin checks.
A packaged app and the browser dev server may need different backend configs.

Never put passwords or tokens in localStorage, sessionStorage, persisted
React state, URL parameters, analytics, logs or crash reports.

## 4. HTTP contract

All paths below are relative to the API root. Send JSON bodies with
`Content-Type: application/json`. Protected routes require
`Authorization: Bearer <access_token>`. No cookie alone authorizes them.
Only login and refresh require `X-Client-Type`. A 204 has no JSON body.

| Method and path | Authentication | Request | Success |
| --- | --- | --- | --- |
| POST `/auth/register` | Public | `username`, `email`, `password` | 201 Profile |
| POST `/auth/login` | Client header | `identifier`, `password` | 200 Tokens |
| POST `/auth/refresh` | Client header and refresh credential | Web empty, mobile `{"refresh_token":"..."}` | 200 Tokens |
| GET `/auth/me` | Bearer | None | 200 Profile |
| GET `/auth/sessions` | Bearer | None | 200 SessionInfo array, newest first |
| DELETE `/auth/sessions/{session_id}` | Bearer | Session UUID in path | 204 |
| POST `/auth/logout` | Bearer | None | 204 |
| POST `/auth/logout-all` | Bearer | None | 204 |
| PUT `/auth/password` | Bearer | `current_password`, `new_password` | 204 |

### Form inputs

```json
{
  "username": "river_01",
  "email": "river@example.com",
  "password": "example passphrase for local tests"
}
```

- Username must match `^[a-zA-Z0-9_]{3,255}$`. Use an email input with a
  maximum length of 255. Registration and replacement passwords require
  15–256 characters. Preserve whitespace in passwords. Confirm password
  locally and omit the confirmation field from the request.
- After a 201, prefill the login identifier from the returned profile.
  Send `{"identifier":"river_01","password":"example passphrase for local tests"}`.
  The identifier can also be an email. Trim the identifier. Login accepts
  1–255 identifier characters and a password up to 256 characters.
- For password changes send the existing password as `current_password`
  and the replacement as `new_password`. They must differ.
- Disable submit while a request is pending. Clear password fields when
  leaving a screen. Do not hash passwords in the client.

### Response types

```ts
type Profile = {
  username: string
  email: string
  created_at: string | null
}

type Tokens = {
  access_token: string
  token_type: "bearer"
  expires_in: number // seconds, currently 900
  refresh_token?: string // present only in mobile responses
}

type SessionInfo = {
  id: string // UUID
  client: "web" | "mobile"
  user_agent: string
  client_ip: string | null
  created_at: string
  expires_at: string
}
```

Timestamps are ISO 8601 strings. Render them in the user's local time.
The sessions response has no `is_current` field. For a “This device” badge,
compare the access JWT's decoded `sid` with the row ID for display only.
The server decides authorization. Never embed the JWT signing secret.

## 5. Implement the React flow

Suggested files under `mobile-app/src/`:

| File | Responsibility |
| --- | --- |
| `lib/auth/types.ts` | API response and request types |
| `lib/auth/transport.ts` | Browser fetch or native commands, error parsing and token delivery |
| `lib/auth/session.ts` | In-memory access token, expiry, shared refresh promise and logout cleanup |
| `components/AuthProvider.tsx` | Profile, startup state and actions exposed through context |
| `screens/LoginScreen.tsx`, `screens/RegisterScreen.tsx` | Sign-in and registration forms |
| `screens/SessionsScreen.tsx`, `screens/ChangePasswordScreen.tsx` | Device management and password changes |

Wrap App in the provider in [main.tsx](../mobile-app/src/main.tsx).
Keep onboarding completion separate from authentication.

| State | What to show | Next action |
| --- | --- | --- |
| Restoring | Loading screen | Try refresh once, then fetch the profile |
| Signed out | Onboarding, login or registration | Login, then fetch the profile |
| Signed in | Home and protected screens | Refresh before expiry or after a qualifying 401 |
| Connection unavailable | Retry screen | Resume without exposing a previous user's data |

### Browser request examples

These helpers show the wire format. Call them through the shared session
manager described below. Use the native transport for packaged builds.

```ts
const api = import.meta.env.VITE_API_URL ?? "http://localhost:8000"

async function webRequest<T>(
  path: string,
  method: string,
  body?: unknown,
  access?: string,
): Promise<T> {
  const headers = new Headers()
  if (path === "/auth/login" || path === "/auth/refresh") {
    headers.set("X-Client-Type", "web")
  }
  if (body !== undefined) headers.set("Content-Type", "application/json")
  if (access) headers.set("Authorization", "Bearer " + access)
  const res = await fetch(api + path, {
    method, headers, credentials: "include", cache: "no-store",
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw Object.assign(new Error("Request failed"), {
      status: res.status, detail: error.detail,
    })
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

const login = (identifier: string, password: string) =>
  webRequest<Tokens>("/auth/login", "POST", { identifier, password })
const refresh = () => webRequest<Tokens>("/auth/refresh", "POST")
const me = (access: string) =>
  webRequest<Profile>("/auth/me", "GET", undefined, access)
const logout = (access: string) =>
  webRequest<void>("/auth/logout", "POST", undefined, access)
```

### Refresh without replaying tokens

The app uses React StrictMode. Keep one session manager outside the render
cycle so repeated mount effects and concurrent requests share the same
in-flight operation. This example coordinates a single JavaScript runtime.

```ts
let pending: Promise<Tokens> | undefined

function refreshOnce(rotateAndStore: () => Promise<Tokens>) {
  if (!pending) {
    pending = rotateAndStore().finally(() => { pending = undefined })
  }
  return pending
}
```

1. After login or refresh, record `Date.now() + expires_in * 1000`. Mobile
   must securely replace the previous refresh token before resolving the
   shared promise. If storage fails, discard credentials and require login.
2. Refresh about 30 seconds before expiry, or check expiry when the app
   resumes. Recheck before a protected request because timers can pause.
   Across browser tabs, serialize refreshes with a same-origin Web Lock.
   A module-level promise covers only one tab. Broadcast logout to other tabs.
3. On a protected read returning 401, first check whether another request
   already replaced the access token. Otherwise await the shared refresh.
   Retry the read once. Never loop or automatically replay financial writes.
4. Never run the interceptor on login, registration or refresh. A password
   change can return 401 for a wrong current password. Check the session
   separately with `/auth/me` before treating that as session expiry.
5. A refresh 401 ends the session. Clear local state and show login. If the
   refresh response was lost, the previous token may already be consumed.
   Avoid blind retries. Require login when rotation outcome is unknown.
6. Serialize logout and account changes with pending refreshes. Ignore stale
   responses from an earlier session. On logout, clear tokens, user-specific
   caches, forms and timers. For a failed offline logout, explain that server
   revocation is unconfirmed. JavaScript cannot clear the HttpOnly cookie.
   Suppress automatic restoration until logout is confirmed or the user
   explicitly signs in again.

### Security and session screens

- List active sessions using the client type, creation time, expiry and
  device information. Treat the user agent as untrusted text.
- Confirm before revoking a session or signing out everywhere. After a
  successful remote revocation reload the list. If the current session
  was revoked, go to login.
- On successful password change or logout-all, discard local auth state and
  return to login. Other devices lose access on their next protected call.

## 6. Error handling

Most errors use `{"detail":"message"}`. Validation failures use
`{"detail":[{"loc":["body","password"],"msg":"..."}]}`. Map the last
location component to the corresponding field. Header errors usually
indicate a client integration issue.

| Status | Frontend behavior |
| --- | --- |
| 400 | Ask for a different new password. |
| 401 | Show generic invalid credentials on login. Handle session failures as described above. |
| 403 | Check the request Origin and backend WEB_ORIGIN. Browser CORS errors can appear as a network failure. |
| 404 | The requested session is unavailable. Reload the user's sessions. |
| 409 | Show “Username or email unavailable” on registration. |
| 422 | Display field validation errors. Check the client header and JSON shape. |
| 429 | Pause password operations for 60 seconds. Registration, login and password changes share 15 attempts per IP per minute per backend process. |
| Network or 5xx | Show a recoverable service error. Avoid replaying a possibly consumed refresh token. |

## 7. Acceptance checklist

- [ ] Register, handle duplicate registration and log in by username and email.
- [ ] Confirm Home never appears before profile verification, including on reload.
- [ ] Verify web responses omit refresh tokens and the browser accepts the cookie.
- [ ] Restart the packaged app and restore the session from secure storage.
- [ ] Trigger concurrent profile requests at expiry. Confirm one rotation per runtime and no accidental replay under StrictMode.
- [ ] Check a wrong password, invalid fields, rate limiting and offline recovery.
- [ ] Log in on two devices. Revoke one and verify the other stays active.
- [ ] Change the password and verify both sessions fail and only the new password works.
- [ ] Sign out, reload and confirm no cached account data appears.
- [ ] Run `make test` from the root against a migrated development database.
      [Backend tests](../backend/tests/test_auth.py) cover the API. Test browser
      cookies, CORS and native secure storage separately on actual clients.
