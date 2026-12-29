# Shortly — Smart URL Shortener

A clean, beginner-friendly URL Shortener built with Node.js, Express, MongoDB, and Redis. Designed to demonstrate core backend engineering concepts including REST APIs, caching, rate limiting, URL expiration, and click analytics.

## Features

- **URL Shortening:** Generates a unique 7-character alphanumeric short code for valid HTTP/HTTPS URLs.
- **Fast Redirection with Redis Caching:** Checks Redis before querying MongoDB, with automatic fallback to MongoDB if Redis is unavailable.
- **URL Expiration:** Supports optional expiry periods (`1 day`, `7 days`, `30 days`, or `No expiry`).
- **Click Analytics:** Tracks total clicks for each short URL and displays them in the dashboard.
- **Rate Limiting:** Limits repeated URL creation requests from the same IP (`429 Too Many Requests`).
- **Minimal Dashboard:** Responsive HTML/CSS/JS frontend using the Montserrat font.

## Tech Stack

- **Frontend:** HTML, CSS, Vanilla JavaScript (Montserrat via Google Fonts)
- **Backend:** Node.js, Express.js
- **Database:** MongoDB (Mongoose)
- **Cache:** Redis (`redis` client)
- **Rate Limiting:** `express-rate-limit`
- **Testing:** Postman

## Project Structure

```text
shortly/
├── public/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── config/
│   ├── database.js
│   └── redis.js
├── models/
│   └── Url.js
├── routes/
│   └── urlRoutes.js
├── middleware/
│   └── rateLimiter.js
├── server.js
├── package.json
├── .env.example
├── .gitignore
├── README.md
└── PROJECT_EXPLANATION.md
```

## Setup & Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/diya0116/shortly-url-shortner-with-redis
   cd url_shortner_distributedSys
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   Copy `.env.example` to `.env` and update values if needed:
   ```bash
   cp .env.example .env
   ```

4. **Start MongoDB and Redis**
   Make sure MongoDB (`27017`) and Redis (`6379`) are running locally. (If Redis is not running, the app will automatically fall back to MongoDB.)

5. **Run the server**
   ```bash
   npm start
   ```
   Open `http://localhost:5000` in your browser.

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/shorten` | Create a new short URL (rate limited) |
| `GET` | `/api/urls` | Fetch all shortened URLs |
| `DELETE` | `/api/urls/:shortCode` | Delete a short URL from MongoDB and Redis |
| `GET` | `/:shortCode` | Redirect to the original URL |
| `GET` | `/api/health` | Health check endpoint |

<!-- ## Screenshots

- _Dashboard Screenshot Placeholder_
- _Postman Test Screenshot Placeholder_

## Detailed Guide

For a complete, beginner-friendly walkthrough of the architecture, Redis caching, Postman testing, and interview Q&A, see [PROJECT_EXPLANATION.md](./PROJECT_EXPLANATION.md). -->
