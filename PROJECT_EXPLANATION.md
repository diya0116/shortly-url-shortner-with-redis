# Shortly — Complete Project Explanation

This document explains the **Shortly** URL Shortener from start to finish in simple, beginner-friendly language so you can understand, explain, debug, and discuss every part of the system in technical interviews.

---

## 1. What the Project Does and Why It Was Built

**Shortly** takes a long web address (for example, `https://www.amazon.com/dp/B09V3KXJPB/ref=...`) and converts it into a short, easy-to-share link (for example, `http://localhost:5000/aB3xY9z`). When someone visits the short link, the server redirects them to the original URL.

It was built to demonstrate practical backend engineering fundamentals:
- Designing clean REST APIs
- Persisting data in a database (MongoDB)
- Speeding up frequent reads with an in-memory cache (Redis)
- Protecting endpoints from abuse (rate limiting)
- Handling errors gracefully without crashing or leaking internal details

---

## 2. Technologies Used and Why Each Was Selected

| Technology | Role | Why It Was Selected |
| :--- | :--- | :--- |
| **HTML, CSS, Vanilla JS** | Frontend UI | Simple, fast, zero build tools, easy to understand every line. |
| **Montserrat (Google Fonts)** | Typography | Clean, readable, professional font. |
| **Node.js + Express.js** | Backend server & REST API | Lightweight, non-blocking I/O, ideal for I/O-heavy web apps like redirects. |
| **MongoDB + Mongoose** | Primary database | Stores URL documents flexibly and enforces schema/unique indexes cleanly. |
| **Redis** | In-memory cache | Stores data in RAM for sub-millisecond reads during redirects. |
| **express-rate-limit** | Rate limiting middleware | Simple, standard way to block spam from a single IP. |
| **Postman** | API & performance testing | Lets us test every endpoint, status code, and response time easily. |

---

## 3. Overall Architecture

```text
Browser / Postman
       │
       ▼
Express Server (server.js)
  ├── Static Files (public/)
  ├── Rate Limiter (middleware/rateLimiter.js)
  └── Routes (routes/urlRoutes.js)
         ├──► Redis Cache (config/redis.js)   [Fast, in-memory lookup]
         └──► MongoDB (config/database.js)    [Persistent storage]
```

- **Frontend** handles user input, displays the generated short URL, and renders the URL history table.
- **Backend (Express)** validates requests, enforces rate limits, generates short codes, and coordinates between Redis and MongoDB.
- **MongoDB** is the source of truth where every URL and its click count live permanently.
- **Redis** is a fast temporary cache sitting in front of MongoDB to speed up redirects.

---

## 4. Complete Folder Structure and Purpose of Each File

- `server.js`: Starts the Express app, connects to MongoDB and Redis, serves static files from `public/`, mounts routes, and handles unexpected errors.
- `config/database.js`: Connects to MongoDB using Mongoose and logs connection status.
- `config/redis.js`: Connects to Redis and provides `getCachedUrl`, `setCachedUrl`, and `deleteCachedUrl` helpers with safe fallback if Redis is down.
- `models/Url.js`: Defines the MongoDB schema (`originalUrl`, `shortCode`, `clicks`, `createdAt`, `expiresAt`).
- `middleware/rateLimiter.js`: Configures `express-rate-limit` to allow max 10 URL creation requests per minute per IP.
- `routes/urlRoutes.js`: Implements `POST /api/shorten`, `GET /api/urls`, `DELETE /api/urls/:shortCode`, and `GET /:shortCode`.
- `public/index.html`: Single-page dashboard markup.
- `public/style.css`: Minimal, responsive styling using Montserrat.
- `public/script.js`: Frontend logic using `fetch()` to talk to the backend APIs.
- `.env.example`: Template for environment variables (`PORT`, `BASE_URL`, `MONGO_URI`, `REDIS_URL`).

---

## 5. How the Frontend Communicates with the Backend

The frontend (`public/script.js`) uses the browser's built-in `fetch()` API to send HTTP requests with JSON payloads:
- When you submit the form, `script.js` sends a `POST /api/shorten` request with `{ originalUrl, expiry }`.
- When the page loads (or after creating/deleting a link), `script.js` calls `GET /api/urls` and builds the table rows dynamically.
- When you click **Delete**, `script.js` sends `DELETE /api/urls/:shortCode` and refreshes the table.

---

## 6. Every API Endpoint and Its Purpose

1. **`POST /api/shorten`**
   - **Purpose:** Creates a new short URL.
   - **Request Body:** `{ "originalUrl": "https://example.com", "expiry": "7d" }`
   - **Success:** `201 Created` with `{ shortCode, shortUrl, originalUrl, createdAt, expiresAt, clicks }`.
   - **Errors:** `400` (missing/invalid URL), `429` (rate limit exceeded), `503` (DB unavailable).

2. **`GET /api/urls`**
   - **Purpose:** Returns all shortened URLs sorted newest-first.
   - **Success:** `200 OK` with `{ urls: [...] }`.

3. **`DELETE /api/urls/:shortCode`**
   - **Purpose:** Deletes a short URL from MongoDB and removes it from Redis.
   - **Success:** `200 OK` with `{ message: "Short URL deleted successfully." }`.
   - **Errors:** `404` if `shortCode` does not exist.

4. **`GET /:shortCode`**
   - **Purpose:** Redirects the visitor to `originalUrl`.
   - **Success:** `302 Found` redirect to `originalUrl`.
   - **Errors:** `404` (not found), `410` (expired link).

5. **`GET /api/health`**
   - **Purpose:** Simple check to verify the server is running (`200 OK`).

---

## 7. How MongoDB Stores URL Information

Each shortened link is stored as a document in the `urls` collection:

```json
{
  "_id": "66a1...",
  "originalUrl": "https://developer.mozilla.org/en-US/docs/Web/JavaScript",
  "shortCode": "aB3xY9z",
  "clicks": 12,
  "createdAt": "2026-12-29T13:30:00.000Z",
  "expiresAt": "2027-01-05T13:30:00.000Z"
}
```

The `shortCode` field has `unique: true` and `index: true`. An index works like a book's index—MongoDB can find a `shortCode` directly without scanning every document in the collection.

---

## 8. How Redis Caching Works

Redis is an **in-memory key-value database** (data lives in RAM instead of on disk).
In `config/redis.js`, we store each cached URL under the key `url:<shortCode>` with a JSON value `{ "originalUrl": "...", "expiresAt": "..." }` and a **TTL (Time-To-Live)** of `3600` seconds (1 hour). After 1 hour, Redis automatically deletes the key so memory stays clean.

---

## 9. What Cache Hit and Cache Miss Mean

- **Cache Hit:** The `shortCode` is found in Redis. The server skips MongoDB for the lookup and redirects immediately.
- **Cache Miss:** The `shortCode` is not in Redis (first visit, or TTL expired). The server queries MongoDB, redirects the user, and saves the result in Redis so the *next* visit will be a cache hit.

We use the **Cache-Aside** pattern:
1. Check Redis first.
2. On hit -> return cached URL.
3. On miss -> read from MongoDB, write to Redis, return URL.

---

## 10. Complete URL Shortening Flow (Step by Step)

1. User enters a long URL and chooses an expiry (`No expiry`, `1 day`, `7 days`, or `30 days`).
2. Frontend sends `POST /api/shorten`.
3. `createUrlLimiter` checks if this IP has exceeded 10 requests in the last minute.
4. Route handler validates that `originalUrl` is non-empty and uses `http://` or `https://`.
5. `generateShortCode()` creates a random 7-character alphanumeric string using `crypto.randomInt`.
6. Server saves the document to MongoDB (retrying up to 5 times if a duplicate `shortCode` occurs).
7. Server responds with `201 Created` and the full `shortUrl`.
8. Frontend displays the short URL with a Copy button and refreshes the history table.

---

## 11. Complete URL Redirection Flow (Step by Step)

1. Visitor opens `http://localhost:5000/aB3xY9z`.
2. Server checks Redis for key `url:aB3xY9z`.
3. **If Cache Hit:**
   - Verify `expiresAt` has not passed. If expired, delete from Redis and return `410`.
   - Increment `clicks` in MongoDB in the background (`$inc: { clicks: 1 }`).
   - Redirect (`302`) to `originalUrl`.
4. **If Cache Miss (or Redis is offline):**
   - Query MongoDB for `shortCode: "aB3xY9z"`.
   - If not found, return `404`.
   - If expired, return `410`.
   - Increment `clicks` in MongoDB.
   - Save `{ originalUrl, expiresAt }` into Redis with a TTL.
   - Redirect (`302`) to `originalUrl`.

---

## 12. How URL Expiration Works

When creating a URL, `calculateExpiryDate()` adds 1, 7, or 30 days to the current date (or stores `null` for no expiry).
During redirection, the server compares `expiresAt` with `new Date()`. If `expiresAt < new Date()`, the link is expired:
- The server returns HTTP `410 Gone` with `"This short URL has expired."`
- If it was cached in Redis, it is deleted from Redis.
- In the dashboard table, the Expiry column shows `Expired`.

---

## 13. How Click Analytics Works

Every document has a `clicks` counter starting at `0`. Whenever `GET /:shortCode` successfully redirects a visitor, MongoDB runs an atomic increment:

```javascript
Url.updateOne({ shortCode }, { $inc: { clicks: 1 } })
```

Using `$inc` is important because if two people click the link at the exact same millisecond, MongoDB safely increments both instead of overwriting one with the other.

---

## 14. How Rate Limiting Works

`middleware/rateLimiter.js` uses `express-rate-limit` on `POST /api/shorten`:
- `windowMs: 60 * 1000` (1 minute)
- `max: 10` (maximum 10 requests per IP per minute)

If a user or script sends an 11th request within the same minute, the middleware blocks it before it reaches the database and returns HTTP `429 Too Many Requests`.

---

## 15. Error Handling

- **Invalid/Missing URL:** Returns `400 Bad Request` with a clear message.
- **Duplicate Short Code:** Caught via MongoDB error code `11000` and retried automatically.
- **Non-existent Short Code:** Returns `404 Not Found`.
- **Expired Link:** Returns `410 Gone`.
- **Rate Limit Exceeded:** Returns `429 Too Many Requests`.
- **Redis Down:** Caught inside `config/redis.js`; the app logs a warning and falls back to MongoDB seamlessly.
- **MongoDB Down:** Routes check `mongoose.connection.readyState === 1` and catch errors, returning `503 Service Unavailable` without exposing internal stack traces.

---

## 16. How to Install and Run Locally

1. Install **Node.js**, **MongoDB**, and **Redis**.
2. Run `npm install` in the project folder.
3. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
4. Start MongoDB (`mongod`) and Redis (`redis-server`).
5. Run `npm start`.
6. Visit `http://localhost:5000`.

---

## 17. How to Test Every Feature Using Postman

1. **Create Short URL (`POST http://localhost:5000/api/shorten`)**
   - Body -> raw -> JSON:
     ```json
     { "originalUrl": "https://example.com", "expiry": "7d" }
     ```
   - Verify status `201` and copy the `shortCode`.

2. **Test Validation (`POST http://localhost:5000/api/shorten`)**
   - Send `{ "originalUrl": "not-a-url" }` -> Expect `400 Bad Request`.

3. **Test Redirect & Cache Hit vs Cache Miss (`GET http://localhost:5000/<shortCode>`)**
   - In Postman Settings, turn OFF **"Automatically follow redirects"** so you can inspect the `302` response and response time.
   - First request: Check server terminal -> `[CACHE MISS] <shortCode>`. Note the response time.
   - Second request: Check server terminal -> `[CACHE HIT] <shortCode>`. Note the faster response time!

4. **Test 404 (`GET http://localhost:5000/doesnotexist`)**
   - Expect `404 Not Found`.

5. **Test Click Analytics (`GET http://localhost:5000/api/urls`)**
   - Verify `clicks` increased by 1 for each redirect.

6. **Test Rate Limiting (`POST http://localhost:5000/api/shorten`)**
   - Send 11 requests within 1 minute -> The 11th request returns `429 Too Many Requests`.

7. **Test Delete (`DELETE http://localhost:5000/api/urls/<shortCode>`)**
   - Expect `200 OK`. Visiting `/<shortCode>` afterward returns `404`.

---

## 18. Important Interview Questions and Answers

**Q1: Why did you use Redis in addition to MongoDB?**
> URL shorteners are **read-heavy** systems (many more redirects than creations). Redis stores hot shortCode mappings in RAM, giving sub-millisecond lookups and protecting MongoDB from heavy read traffic.

**Q2: What happens if Redis goes down?**
> Every Redis operation in `config/redis.js` is wrapped in `try/catch` and tracks connection state. If Redis is down, `getCachedUrl()` returns `null`, and the route automatically falls back to MongoDB without crashing.

**Q3: Why did you use a 7-character alphanumeric code?**
> There are 62 alphanumeric characters (`A-Z`, `a-z`, `0-9`). $62^7 \approx 3.5$ trillion unique combinations, which is plenty for a large-scale URL shortener while keeping links short.

**Q4: How do you handle short code collisions?**
> The `shortCode` field has a `unique` index in MongoDB. If a randomly generated code already exists, MongoDB throws duplicate key error `11000`, and our loop catches it and generates a new code (up to 5 retries).

**Q5: Why use `$inc` for click counts instead of reading `clicks`, adding 1, and saving?**
> Read-then-write causes race conditions when two users click at the same time (lost updates). `$inc` performs an atomic increment inside MongoDB.

**Q6: Why do you return `302` (Temporary) vs `301` (Permanent) redirect?**
> `301` tells browsers to cache the redirect permanently, which means future clicks go straight to the destination URL and bypass our server—breaking click analytics and expiration checks. `302` ensures requests still hit our server so we can count clicks and check expiry.
