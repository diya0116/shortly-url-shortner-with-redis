const { createClient } = require('redis');

// ============================================================================
// CACHE CONFIGURATION (Redis)
// ============================================================================
// Why Redis?
// Redirection is the most frequent operation in a URL shortener. Reading from
// Redis (in-memory) takes < 1 ms, whereas querying MongoDB (disk/network) is
// much slower. By caching shortCode -> originalUrl mappings in Redis, we reduce
// database load and make redirects much faster.
//
// Graceful Fallback:
// If Redis is offline or throws an error, the application does NOT crash.
// Every cache helper catches errors and returns null/false so the route handler
// automatically falls back to MongoDB.

const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

const redisClient = createClient({
  url: redisUrl,
  socket: {
    connectTimeout: 3000,
    // Retry with a capped delay so the server doesn't spam logs if Redis is down
    reconnectStrategy: (retries) => {
      if (retries > 5) {
        return false; // Stop reconnecting after 5 attempts; rely on MongoDB fallback
      }
      return Math.min(retries * 500, 3000);
    },
  },
});

let isRedisConnected = false;

redisClient.on('ready', () => {
  isRedisConnected = true;
  console.log('Redis connected and ready.');
});

redisClient.on('end', () => {
  isRedisConnected = false;
});

// Always attach an 'error' listener so Redis outages do not crash Node.js
redisClient.on('error', (error) => {
  isRedisConnected = false;
  console.warn('Redis unavailable (falling back to MongoDB):', error.message);
});

/**
 * Attempts to connect to Redis at server startup.
 * Failure is non-fatal: the app continues running using MongoDB directly.
 */
async function connectRedis() {
  try {
    await redisClient.connect();
  } catch (error) {
    isRedisConnected = false;
    console.warn('Could not connect to Redis on startup. Continuing with MongoDB only.');
  }
}

/**
 * Looks up a cached URL entry by its shortCode.
 * Returns the parsed object { originalUrl, expiresAt } on a CACHE HIT,
 * or null on a CACHE MISS or Redis failure.
 */
async function getCachedUrl(shortCode) {
  if (!isRedisConnected) {
    return null;
  }

  try {
    const cachedValue = await redisClient.get(`url:${shortCode}`);
    if (!cachedValue) {
      return null; // Cache miss
    }
    return JSON.parse(cachedValue); // Cache hit
  } catch (error) {
    console.warn('Redis read error (falling back to MongoDB):', error.message);
    return null;
  }
}

/**
 * Stores a URL entry in Redis with a Time-To-Live (TTL) in seconds.
 * After ttlSeconds, Redis automatically deletes the key to free memory
 * and prevent stale data.
 */
async function setCachedUrl(shortCode, data, ttlSeconds = 3600) {
  if (!isRedisConnected || ttlSeconds <= 0) {
    return;
  }

  try {
    await redisClient.set(`url:${shortCode}`, JSON.stringify(data), {
      EX: ttlSeconds,
    });
  } catch (error) {
    console.warn('Redis write error (continuing without cache):', error.message);
  }
}

/**
 * Removes a shortCode from Redis (used when a user deletes a URL).
 */
async function deleteCachedUrl(shortCode) {
  if (!isRedisConnected) {
    return;
  }

  try {
    await redisClient.del(`url:${shortCode}`);
  } catch (error) {
    console.warn('Redis delete error:', error.message);
  }
}

module.exports = {
  connectRedis,
  getCachedUrl,
  setCachedUrl,
  deleteCachedUrl,
};
