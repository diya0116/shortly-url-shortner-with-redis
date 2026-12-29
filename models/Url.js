const mongoose = require('mongoose');

// ============================================================================
// URL MODEL (MongoDB Schema)
// ============================================================================
// Defines the structure of each shortened URL document stored in MongoDB.

const urlSchema = new mongoose.Schema({
  // The full destination URL provided by the user (e.g., https://example.com/page)
  originalUrl: {
    type: String,
    required: [true, 'Original URL is required'],
    trim: true,
  },

  // Unique 7-character alphanumeric identifier (e.g., aB3xY9z)
  // Indexed and unique so lookups during redirection are fast and collisions are prevented
  shortCode: {
    type: String,
    required: true,
    unique: true,
    index: true,
    trim: true,
  },

  // Total number of times this short URL has been visited
  clicks: {
    type: Number,
    default: 0,
  },

  // Timestamp when the short URL was created
  createdAt: {
    type: Date,
    default: Date.now,
  },

  // Optional expiration timestamp (null means the link never expires)
  expiresAt: {
    type: Date,
    default: null,
  },
});

module.exports = mongoose.model('Url', urlSchema);
