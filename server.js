require('dotenv').config();

const express = require('express');
const path = require('path');
const connectDatabase = require('./config/database');
const { connectRedis } = require('./config/redis');
const urlRoutes = require('./routes/urlRoutes');

// ============================================================================
// SERVER ENTRY POINT
// ============================================================================

const app = express();
const PORT = process.env.PORT || 5000;

// Trust proxy headers if deployed behind Nginx/Render/etc. so rate limiting uses the real client IP
app.set('trust proxy', 1);

// Parse incoming JSON request bodies
app.use(express.json());

// Serve static frontend files (HTML, CSS, JS) from the /public folder
app.use(express.static(path.join(__dirname, 'public')));

// Ignore browser favicon requests so they don't hit the /:shortCode route
app.get('/favicon.ico', (req, res) => res.status(204).end());

// Simple health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Ensure database and cache are connected before handling requests (useful for serverless like Vercel)
let isInitialized = false;
app.use(async (req, res, next) => {
  if (!isInitialized) {
    try {
      await connectDatabase();
      await connectRedis();
      isInitialized = true;
    } catch (error) {
      return res.status(503).json({ error: 'Database is temporarily unavailable.' });
    }
  }
  next();
});

// Register URL shortening, listing, deletion, and redirection routes
app.use('/', urlRoutes);

// Global error-handling middleware (prevents internal stack traces from leaking to users)
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }

  console.error('Unhandled server error:', err.message);
  return res.status(500).json({ error: 'Internal server error.' });
});

// ============================================================================
// START SERVER
// ============================================================================

async function startServer() {
  try {
    // Connect to MongoDB (required) and Redis (optional, with fallback)
    await connectDatabase();
    await connectRedis();
    isInitialized = true;

    app.listen(PORT, () => {
      console.log(`Shortly server running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Server startup failed. Please check your database configuration.');
    process.exit(1);
  }
}

// Start the HTTP server only when run directly (e.g., `npm start`), not when imported by Vercel
if (require.main === module) {
  startServer();
}

module.exports = app;
