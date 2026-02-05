const { Pool, types } = require('pg');
require('dotenv').config();

// Parse NUMERIC(1700) types as floats
types.setTypeParser(1700, (val) => parseFloat(val));

if (!process.env.DATABASE_URL) {
  console.error("❌ CRITICAL ERROR: DATABASE_URL environment variable is not defined!");
}

const ensureSslMode = (conn) => {
  if (!conn) return conn;
  try {
    const u = new URL(conn);
    if (!u.searchParams.has('sslmode')) {
      u.searchParams.set('sslmode', 'verify-full');
    }
    return u.toString();
  } catch (e) {
    // Fallback for non-URL-style connection strings
    if (conn.includes('sslmode=')) return conn;
    return conn + (conn.includes('?') ? '&' : '?') + 'sslmode=verify-full';
  }
};

const connectionString = ensureSslMode(process.env.DATABASE_URL);

const pool = new Pool({
  connectionString,
  ssl: {
    rejectUnauthorized: false
  }
});

// Initialize database schema
const initDB = async () => {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id VARCHAR(255) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        amount DECIMAL(10, 2) NOT NULL,
        category VARCHAR(50) NOT NULL,
        date TIMESTAMP NOT NULL,
        note TEXT,
        created_at TIMESTAMP NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_expenses_user_id ON expenses(user_id);
      CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
      CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category);

      CREATE TABLE IF NOT EXISTS user_settings (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        monthly_budget DECIMAL(10, 2) DEFAULT 0,
        deposit_balance DECIMAL(10, 2) DEFAULT 0,
        current_month VARCHAR(7) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS app_updates (
        id SERIAL PRIMARY KEY,
        version VARCHAR(50) NOT NULL UNIQUE,
        download_link TEXT NOT NULL,
        release_notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS debt_transactions (
        id VARCHAR(255) PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        type VARCHAR(10) NOT NULL CHECK (type IN ('GIVEN', 'TAKEN')),
        amount DECIMAL(10, 2) NOT NULL,
        person_name VARCHAR(255) NOT NULL,
        date TIMESTAMP NOT NULL,
        due_date TIMESTAMP,
        status VARCHAR(10) NOT NULL CHECK (status IN ('PENDING', 'SETTLED')),
        note TEXT,
        settled_date TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_debt_user_id ON debt_transactions(user_id);
      CREATE INDEX IF NOT EXISTS idx_debt_status ON debt_transactions(status);
      CREATE INDEX IF NOT EXISTS idx_debt_type ON debt_transactions(type);
    `);
    console.log('✅ Database schema initialized');
  } catch (error) {
    console.error('❌ Error initializing database:', error);
    throw error;
  } finally {
    client.release();
  }
};

module.exports = { pool, initDB };
