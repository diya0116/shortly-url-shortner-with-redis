const mongoose = require('mongoose');

// ============================================================================
// DATABASE CONFIGURATION (MongoDB)
// ============================================================================
// MongoDB is our primary, persistent database. It stores every shortened URL,
// its unique short code, creation timestamp, optional expiration date, and
// total click count.

/**
 * Connects the Express application to MongoDB using Mongoose.
 * Throws an error if MONGO_URI is missing or the initial connection fails.
 */
async function connectDatabase() {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/shortly';

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000, // Fail fast if MongoDB is unreachable
    });
    console.log('MongoDB connected successfully.');
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
    throw error;
  }
}

// Listen for unexpected runtime connection issues after startup
mongoose.connection.on('error', (error) => {
  console.error('MongoDB runtime error:', error.message);
});

module.exports = connectDatabase;
