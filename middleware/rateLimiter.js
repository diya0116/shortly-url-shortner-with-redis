const rateLimit = require('express-rate-limit');

// ============================================================================
// RATE LIMITING MIDDLEWARE
// ============================================================================
// Protects the URL creation endpoint from spam or abuse by limiting how many
// requests a single IP address can make within a short time window.

const createUrlLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 10, // Allow at most 10 URL creation requests per IP per minute
  standardHeaders: true, // Send RateLimit-* headers in the response
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: 'Too many requests. Please wait a minute before creating more short URLs.',
    });
  },
});

module.exports = {
  createUrlLimiter,
};
