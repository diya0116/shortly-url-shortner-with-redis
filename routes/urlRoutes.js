const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Url = require('../models/Url');
const { getCachedUrl, setCachedUrl, deleteCachedUrl } = require('../config/redis');
const { createUrlLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

// Characters used to build 7-character alphanumeric short codes (62^7 = ~3.5 trillion combinations)
const ALPHANUMERIC_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SHORT_CODE_LENGTH = 7;
const DEFAULT_CACHE_TTL_SECONDS = 3600; // 1 hour

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Validates that the provided string is a well-formed HTTP or HTTPS URL.
 */
function isValidUrl(urlString) {
  try {
    const parsedUrl = new URL(urlString);
    return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
  } catch (error) {
    return false;
  }
}

/**
 * Generates a random 7-character alphanumeric short code using Node's crypto module.
 */
function generateShortCode() {
  let code = '';
  for (let i = 0; i < SHORT_CODE_LENGTH; i++) {
    const randomIndex = crypto.randomInt(0, ALPHANUMERIC_CHARS.length);
    code += ALPHANUMERIC_CHARS[randomIndex];
  }
  return code;
}

/**
 * Converts an expiry option ('1d', '7d', '30d', or 'never') into a Date object.
 * Returns null if the link should not expire.
 */
function calculateExpiryDate(expiryOption) {
  const daysMap = {
    '1d': 1,
    '7d': 7,
    '30d': 30,
  };

  const days = daysMap[expiryOption];
  if (!days) {
    return null;
  }

  const expiryDate = new Date();
  expiryDate.setDate(expiryDate.getDate() + days);
  return expiryDate;
}

/**
 * Builds the full short URL using BASE_URL from .env or the incoming request host.
 */
function buildShortUrl(req, shortCode) {
  const baseUrl = (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  return `${baseUrl}/${shortCode}`;
}

/**
 * Checks whether MongoDB is currently connected before running queries.
 */
function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

// ============================================================================
// API ROUTES
// ============================================================================

/**
 * POST /api/shorten
 * Creates a new shortened URL.
 * Protected by rate limiting to prevent abuse from a single IP.
 */
router.post('/api/shorten', createUrlLimiter, async (req, res) => {
  try {
    if (!isDatabaseConnected()) {
      return res.status(503).json({
        error: 'Database is temporarily unavailable. Please try again later.',
      });
    }

    const { originalUrl, expiry } = req.body || {};

    // STEP 1: Validate that a URL was provided
    if (!originalUrl || typeof originalUrl !== 'string' || originalUrl.trim() === '') {
      return res.status(400).json({
        error: 'Please enter a URL to shorten.',
      });
    }

    const trimmedUrl = originalUrl.trim();

    // STEP 2: Validate URL format (must start with http:// or https://)
    if (!isValidUrl(trimmedUrl)) {
      return res.status(400).json({
        error: 'Please enter a valid URL starting with http:// or https://.',
      });
    }

    // STEP 3: Calculate optional expiration date
    const allowedExpiries = ['1d', '7d', '30d', 'never', '', undefined, null];
    if (!allowedExpiries.includes(expiry)) {
      return res.status(400).json({
        error: 'Invalid expiration option. Choose 1d, 7d, 30d, or never.',
      });
    }
    const expiresAt = calculateExpiryDate(expiry);

    // STEP 4: Generate a unique 7-character short code and save to MongoDB.
    // Retry up to 5 times in the rare event of a short code collision.
    let savedUrl = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const shortCode = generateShortCode();
      try {
        savedUrl = await Url.create({
          originalUrl: trimmedUrl,
          shortCode,
          expiresAt,
        });
        break; // Saved successfully
      } catch (dbError) {
        // Error code 11000 means a duplicate shortCode already exists in MongoDB
        if (dbError.code === 11000) {
          continue;
        }
        throw dbError;
      }
    }

    if (!savedUrl) {
      return res.status(500).json({
        error: 'Could not generate a unique short code. Please try again.',
      });
    }

    // STEP 5: Return the created short URL details to the client
    return res.status(201).json({
      shortCode: savedUrl.shortCode,
      shortUrl: buildShortUrl(req, savedUrl.shortCode),
      originalUrl: savedUrl.originalUrl,
      createdAt: savedUrl.createdAt,
      expiresAt: savedUrl.expiresAt,
      clicks: savedUrl.clicks,
    });
  } catch (error) {
    console.error('Error in POST /api/shorten:', error.message);
    return res.status(500).json({
      error: 'Something went wrong while shortening the URL.',
    });
  }
});

/**
 * GET /api/urls
 * Returns all shortened URLs sorted from newest to oldest for the dashboard table.
 */
router.get('/api/urls', async (req, res) => {
  try {
    if (!isDatabaseConnected()) {
      return res.status(503).json({
        error: 'Database is temporarily unavailable. Please try again later.',
      });
    }

    const urlDocs = await Url.find().sort({ createdAt: -1 }).lean();
    const now = new Date();

    const urls = urlDocs.map((doc) => ({
      shortCode: doc.shortCode,
      shortUrl: buildShortUrl(req, doc.shortCode),
      originalUrl: doc.originalUrl,
      createdAt: doc.createdAt,
      expiresAt: doc.expiresAt,
      isExpired: Boolean(doc.expiresAt && new Date(doc.expiresAt) < now),
      clicks: doc.clicks,
    }));

    return res.status(200).json({ urls });
  } catch (error) {
    console.error('Error in GET /api/urls:', error.message);
    return res.status(500).json({
      error: 'Failed to load URL history.',
    });
  }
});

/**
 * DELETE /api/urls/:shortCode
 * Deletes a shortened URL from both MongoDB and Redis cache.
 */
router.delete('/api/urls/:shortCode', async (req, res) => {
  try {
    if (!isDatabaseConnected()) {
      return res.status(503).json({
        error: 'Database is temporarily unavailable. Please try again later.',
      });
    }

    const { shortCode } = req.params;
    const deletedDoc = await Url.findOneAndDelete({ shortCode });

    if (!deletedDoc) {
      return res.status(404).json({
        error: 'Short URL not found.',
      });
    }

    // Remove from Redis so a deleted URL cannot continue redirecting from cache
    await deleteCachedUrl(shortCode);

    return res.status(200).json({
      message: 'Short URL deleted successfully.',
    });
  } catch (error) {
    console.error('Error in DELETE /api/urls/:shortCode:', error.message);
    return res.status(500).json({
      error: 'Failed to delete the short URL.',
    });
  }
});

// ============================================================================
// REDIRECTION ROUTE (Must be registered after /api/* routes)
// ============================================================================

/**
 * GET /:shortCode
 * Redirects the visitor to the original long URL.
 * Uses a Cache-Aside pattern: check Redis first, fall back to MongoDB on miss.
 */
router.get('/:shortCode', async (req, res) => {
  try {
    const { shortCode } = req.params;

    // STEP 1: Check whether the requested URL exists in Redis.
    // This avoids making a database query for frequently accessed URLs.
    const cachedData = await getCachedUrl(shortCode);

    if (cachedData) {
      // CACHE HIT
      console.log(`[CACHE HIT] ${shortCode}`);

      // Check if the cached URL has expired
      if (cachedData.expiresAt && new Date(cachedData.expiresAt) < new Date()) {
        await deleteCachedUrl(shortCode);
        return res.status(410).json({
          error: 'This short URL has expired.',
        });
      }

      // // Increment click count in MongoDB asynchronously so redirect stays fast
      // if (isDatabaseConnected()) {
      //   Url.updateOne({ shortCode }, { $inc: { clicks: 1 } }).catch((err) => {
      //     console.error('Failed to increment click count:', err.message);
      //   });
      // }

      // Wait for the click update so it is not lost on serverless platforms
      if (isDatabaseConnected()) {
        try {
          await Url.updateOne({ shortCode }, { $inc: { clicks: 1 } });
        } catch (err) {
          console.error('Failed to increment click count:', err.message);
        }
      }

      return res.redirect(cachedData.originalUrl);
    }

    // STEP 2: CACHE MISS (or Redis unavailable) -> Query MongoDB.
    console.log(`[CACHE MISS] ${shortCode}`);

    if (!isDatabaseConnected()) {
      return res.status(503).json({
        error: 'Database is temporarily unavailable. Please try again later.',
      });
    }

    const urlDoc = await Url.findOne({ shortCode });

    if (!urlDoc) {
      return res.status(404).json({
        error: 'Short URL not found.',
      });
    }

    // STEP 3: Check if the URL has expired
    if (urlDoc.expiresAt && urlDoc.expiresAt < new Date()) {
      return res.status(410).json({
        error: 'This short URL has expired.',
      });
    }

    // STEP 4: Increment total click count in MongoDB
    await Url.updateOne({ _id: urlDoc._id }, { $inc: { clicks: 1 } });

    // STEP 5: Store the URL in Redis for future requests.
    // If the URL has an expiry sooner than 1 hour, match the Redis TTL to it.
    let ttlSeconds = DEFAULT_CACHE_TTL_SECONDS;
    if (urlDoc.expiresAt) {
      const secondsUntilExpiry = Math.floor((urlDoc.expiresAt.getTime() - Date.now()) / 1000);
      ttlSeconds = Math.min(DEFAULT_CACHE_TTL_SECONDS, Math.max(1, secondsUntilExpiry));
    }

    await setCachedUrl(
      shortCode,
      {
        originalUrl: urlDoc.originalUrl,
        expiresAt: urlDoc.expiresAt,
      },
      ttlSeconds
    );

    // STEP 6: Redirect the user to the original URL
    return res.redirect(urlDoc.originalUrl);
  } catch (error) {
    console.error('Error in GET /:shortCode:', error.message);
    return res.status(500).json({
      error: 'Something went wrong while redirecting.',
    });
  }
});

module.exports = router;
