# LeetTrack AI API

Base URL: `http://localhost:5000/api`

## Auth

`POST /auth/signup`

```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "securePassword123"
}
```

`POST /auth/login`

```json
{
  "email": "aarav@example.com",
  "password": "securePassword123"
}
```

`GET /auth/me`

```http
Authorization: Bearer <jwt>
```

## Profile Sync

`POST /profile/sync`

```json
{
  "profileUrl": "https://leetcode.com/u/leetcode_user/",
  "mode": "internship"
}
```

`GET /profile/me`

Returns the authenticated user and the latest stored snapshot.

## Dashboard

`GET /dashboard?mode=internship`

Returns the latest snapshot, eight-week trend data, and the most recent study plan for the selected mode.

## Recommendations

`POST /recommendations/generate`

```json
{
  "mode": "placement"
}
```

`GET /recommendations/latest?mode=placement`

## DSA Coach Chat

All chat endpoints require `Authorization: Bearer <jwt>`. Conversations belong to the authenticated user; clients cannot select another user's history or profile context.

`GET /chat` returns `{ messages, available }`. The server retains the latest 40 messages (20 completed turns).

`POST /chat`

```json
{
  "message": "Which DSA topic should I practice next, and why?",
  "mode": "internship"
}
```

Messages must contain 1–4,000 characters. `mode` is optional and supports `internship` or `placement`.
The server reads the latest synced LeetCode snapshot on every turn. It sends selected progress metrics, topic counts, and recent accepted problem titles to OpenAI, together with a bounded conversation history. Calendar data that is unavailable is represented as unknown. Without a snapshot, general DSA chat still works.

Successful replies use `text/event-stream` with JSON `data:` frames: `context`, `delta` (`text`), and `done` (`messages`). An `error` frame indicates an incomplete reply. Only completed turns are saved. Validation errors return 400, concurrent requests or requests within five seconds return 429, and an unconfigured AI key returns 503. Requests are limited to 45 seconds, with a database lease preventing overlapping turns for one user.

Set `OPENAI_API_KEY` on the server and optionally `OPENAI_MODEL` (shared with study plans). The key is never sent to the browser. The Vercel chat function allows 60 seconds. Provider response storage is disabled; the application stores recent chat messages in MongoDB.

Chat failures include a safe `code` in JSON or the SSE error frame. Codes distinguish `AI_AUTH_ERROR`, `AI_QUOTA_EXHAUSTED`, `AI_RATE_LIMITED`, `AI_MODEL_UNAVAILABLE`, `AI_ACCESS_DENIED`, `AI_REQUEST_CONFIG_ERROR`, `AI_TIMEOUT`, `AI_RESPONSE_LIMIT`, `AI_SERVICE_UNAVAILABLE`, `CHAT_STORAGE_ERROR`, and `AI_REPLY_FAILED`. Vercel logs record only these safe codes, the operation stage, and a status; raw provider error messages, credentials, and chat content are not logged. Production environment-variable changes require a redeploy.
