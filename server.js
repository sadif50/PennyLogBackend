require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool, initDB } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
const REFRESH_SECRET = process.env.REFRESH_SECRET || 'your-refresh-secret-change-in-production';

// Middleware
app.use(cors());
app.use(express.json());

// Initialize database on startup
initDB().catch(console.error);

// JWT verification middleware
const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.userId;
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
};

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'PennyLog API is running' });
});

// Auth: Signup
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    // Check if user already exists
    const existingUser = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email.toLowerCase()]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Create user
    const result = await pool.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
      [email.toLowerCase(), passwordHash]
    );

    const user = result.rows[0];

    // Generate JWT tokens
    const accessToken = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '1h' });
    const refreshToken = jwt.sign({ userId: user.id }, REFRESH_SECRET, { expiresIn: '7d' });

    res.status(201).json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at
      }
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ error: 'Failed to create account', details: error.message });
  }
});

// Auth: Signin
app.post('/api/auth/signin', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Find user
    const result = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email.toLowerCase()]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = result.rows[0];

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);

    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Generate JWT tokens
    const accessToken = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '1h' });
    const refreshToken = jwt.sign({ userId: user.id }, REFRESH_SECRET, { expiresIn: '7d' });

    res.json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at
      }
    });
  } catch (error) {
    console.error('Signin error:', error);
    res.status(500).json({ error: 'Failed to sign in', details: error.message });
  }
});

// Auth: Refresh token
app.post('/api/auth/refresh', (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token required' });
    }

    try {
      const decoded = jwt.verify(refreshToken, REFRESH_SECRET);
      const newAccessToken = jwt.sign({ userId: decoded.userId }, JWT_SECRET, { expiresIn: '1h' });
      const newRefreshToken = jwt.sign({ userId: decoded.userId }, REFRESH_SECRET, { expiresIn: '7d' });

      res.json({
        accessToken: newAccessToken,
        refreshToken: newRefreshToken
      });
    } catch (error) {
      return res.status(403).json({ error: 'Invalid or expired refresh token' });
    }
  } catch (error) {
    console.error('Refresh token error:', error);
    res.status(500).json({ error: 'Failed to refresh token', details: error.message });
  }
});

// Get all expenses (protected)
app.get('/api/expenses', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM expenses WHERE user_id = $1 ORDER BY date DESC',
      [req.userId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching expenses:', error);
    res.status(500).json({ error: 'Failed to fetch expenses' });
  }
});

// Get single expense (protected)
app.get('/api/expenses/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'SELECT * FROM expenses WHERE id = $1 AND user_id = $2',
      [id, req.userId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Expense not found' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error fetching expense:', error);
    res.status(500).json({ error: 'Failed to fetch expense' });
  }
});

// Create expense (protected)
app.post('/api/expenses', authenticateToken, async (req, res) => {
  try {
    const { id, title, amount, category, date, note, createdAt } = req.body;
    
    const result = await pool.query(
      `INSERT INTO expenses (id, title, amount, category, date, note, created_at, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         amount = EXCLUDED.amount,
         category = EXCLUDED.category,
         date = EXCLUDED.date,
         note = EXCLUDED.note,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [id, title, amount, category, date, note, createdAt, req.userId]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error creating expense:', error);
    res.status(500).json({ error: 'Failed to create expense' });
  }
});

// Update expense (protected)
app.put('/api/expenses/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, amount, category, date, note } = req.body;
    
    const result = await pool.query(
      `UPDATE expenses 
       SET title = $1, amount = $2, category = $3, date = $4, note = $5, updated_at = CURRENT_TIMESTAMP
       WHERE id = $6 AND user_id = $7
       RETURNING *`,
      [title, amount, category, date, note, id, req.userId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Expense not found' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating expense:', error);
    res.status(500).json({ error: 'Failed to update expense' });
  }
});

// Delete expense (protected)
app.delete('/api/expenses/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await pool.query(
      'DELETE FROM expenses WHERE id = $1 AND user_id = $2 RETURNING *',
      [id, req.userId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Expense not found' });
    }
    
    res.json({ message: 'Expense deleted successfully' });
  } catch (error) {
    console.error('Error deleting expense:', error);
    res.status(500).json({ error: 'Failed to delete expense' });
  }
});

// Bulk sync endpoint (protected)
app.post('/api/expenses/sync', authenticateToken, async (req, res) => {
  try {
    const { expenses } = req.body;
    
    if (!Array.isArray(expenses)) {
      return res.status(400).json({ error: 'expenses must be an array' });
    }
    
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      for (const expense of expenses) {
        await client.query(
          `INSERT INTO expenses (id, title, amount, category, date, note, created_at, user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             amount = EXCLUDED.amount,
             category = EXCLUDED.category,
             date = EXCLUDED.date,
             note = EXCLUDED.note,
             updated_at = CURRENT_TIMESTAMP`,
          [
            expense.id,
            expense.title,
            expense.amount,
            expense.category,
            expense.date,
            expense.note,
            expense.createdAt || expense.date || new Date().toISOString(),
            req.userId
          ]
        );
      }
      
      await client.query('COMMIT');
      res.json({ message: 'Sync successful', count: expenses.length });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to sync expenses', details: error.message });
  }
});

// Get user settings (protected)
app.get('/api/settings', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM user_settings WHERE user_id = $1',
      [req.userId]
    );

    if (result.rows.length === 0) {
      // Return default settings if none exist
      return res.json({
        monthlyBudget: 0,
        depositBalance: 0,
        currentMonth: new Date().toISOString().slice(0, 7),
        lastUpdated: new Date().toISOString()
      });
    }

    const settings = result.rows[0];
    res.json({
      monthlyBudget: parseFloat(settings.monthly_budget),
      depositBalance: parseFloat(settings.deposit_balance),
      currentMonth: settings.current_month,
      lastUpdated: settings.updated_at
    });
  } catch (error) {
    console.error('Error fetching settings:', error);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

// Update user settings (protected)
app.put('/api/settings', authenticateToken, async (req, res) => {
  try {
    const { monthlyBudget, depositBalance, currentMonth } = req.body;

    const result = await pool.query(
      `INSERT INTO user_settings (user_id, monthly_budget, deposit_balance, current_month, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET
         monthly_budget = EXCLUDED.monthly_budget,
         deposit_balance = EXCLUDED.deposit_balance,
         current_month = EXCLUDED.current_month,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [req.userId, monthlyBudget, depositBalance, currentMonth]
    );

    const settings = result.rows[0];
    res.json({
      monthlyBudget: parseFloat(settings.monthly_budget),
      depositBalance: parseFloat(settings.deposit_balance),
      currentMonth: settings.current_month,
      lastUpdated: settings.updated_at
    });
  } catch (error) {
    console.error('Error updating settings:', error);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// ==================== DEBT TRANSACTIONS ENDPOINTS ====================

// Get all debt transactions (protected)
app.get('/api/debts', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM debt_transactions WHERE user_id = $1 ORDER BY date DESC',
      [req.userId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching debts:', error);
    res.status(500).json({ error: 'Failed to fetch debts' });
  }
});

// Create debt transaction (protected)
app.post('/api/debts', authenticateToken, async (req, res) => {
  try {
    const { id, type, amount, personName, date, dueDate, status, note, createdAt, updatedAt } = req.body;

    const result = await pool.query(
      `INSERT INTO debt_transactions (id, user_id, type, amount, person_name, date, due_date, status, note, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO UPDATE SET
         type = EXCLUDED.type,
         amount = EXCLUDED.amount,
         person_name = EXCLUDED.person_name,
         date = EXCLUDED.date,
         due_date = EXCLUDED.due_date,
         status = EXCLUDED.status,
         note = EXCLUDED.note,
         updated_at = EXCLUDED.updated_at
       RETURNING *`,
      [id, req.userId, type, amount, personName, date, dueDate || null, status, note, createdAt, updatedAt]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error creating debt:', error);
    res.status(500).json({ error: 'Failed to create debt transaction' });
  }
});

// Settle debt (mark as returned/paid) (protected)
app.put('/api/debts/:id/settle', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `UPDATE debt_transactions 
       SET status = 'SETTLED', settled_date = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND user_id = $2 AND status = 'PENDING'
       RETURNING *`,
      [id, req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Debt not found or already settled' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error settling debt:', error);
    res.status(500).json({ error: 'Failed to settle debt' });
  }
});

// Delete debt transaction (protected)
app.delete('/api/debts/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      'DELETE FROM debt_transactions WHERE id = $1 AND user_id = $2 RETURNING *',
      [id, req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Debt not found' });
    }

    res.json({ message: 'Debt deleted successfully' });
  } catch (error) {
    console.error('Error deleting debt:', error);
    res.status(500).json({ error: 'Failed to delete debt' });
  }
});

// Bulk sync debts endpoint (protected)
app.post('/api/debts/sync', authenticateToken, async (req, res) => {
  try {
    const { debts } = req.body;

    if (!Array.isArray(debts)) {
      return res.status(400).json({ error: 'debts must be an array' });
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // Upsert each debt
      for (const debt of debts) {
        await client.query(
          `INSERT INTO debt_transactions (id, user_id, type, amount, person_name, date, due_date, status, note, settled_date, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (id) DO UPDATE SET
             type = EXCLUDED.type,
             amount = EXCLUDED.amount,
             person_name = EXCLUDED.person_name,
             date = EXCLUDED.date,
             due_date = EXCLUDED.due_date,
             status = EXCLUDED.status,
             note = EXCLUDED.note,
             settled_date = EXCLUDED.settled_date,
             updated_at = EXCLUDED.updated_at`,
          [
            debt.id,
            req.userId,
            debt.type,
            debt.amount,
            debt.personName,
            debt.date,
            debt.dueDate || null,
            debt.status,
            debt.note,
            debt.settledDate || null,
            debt.createdAt,
            debt.updatedAt
          ]
        );
      }

      await client.query('COMMIT');
      res.json({ message: 'Debt sync successful', count: debts.length });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to sync debts', details: error.message });
  }
});

// ==================== APP UPDATE ENDPOINTS ====================

// Get latest app update info (public endpoint)
app.get('/api/app-update', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT version, download_link, release_notes, created_at FROM app_updates ORDER BY created_at DESC LIMIT 1'
    );

    if (result.rows.length === 0) {
      return res.json({
        version: '1.0.1',
        downloadLink: '',
        releaseNotes: 'No updates available',
        createdAt: new Date().toISOString()
      });
    }

    const update = result.rows[0];
    res.json({
      version: update.version,
      downloadLink: update.download_link,
      releaseNotes: update.release_notes,
      createdAt: update.created_at
    });
  } catch (error) {
    console.error('Error fetching app update:', error);
    res.status(500).json({ error: 'Failed to fetch app update info' });
  }
});

// Create or update app version (protected - admin only for now)
app.post('/api/app-update', authenticateToken, async (req, res) => {
  try {
    const { version, downloadLink, releaseNotes } = req.body;

    if (!version || !downloadLink) {
      return res.status(400).json({ error: 'Version and download link are required' });
    }

    const result = await pool.query(
      `INSERT INTO app_updates (version, download_link, release_notes)
       VALUES ($1, $2, $3)
       ON CONFLICT (version) DO UPDATE SET
         download_link = EXCLUDED.download_link,
         release_notes = EXCLUDED.release_notes,
         created_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [version, downloadLink, releaseNotes]
    );

    const update = result.rows[0];
    res.status(201).json({
      version: update.version,
      downloadLink: update.download_link,
      releaseNotes: update.release_notes,
      createdAt: update.created_at
    });
  } catch (error) {
    console.error('Error creating app update:', error);
    res.status(500).json({ error: 'Failed to create app update' });
  }
});

// Listen on all network interfaces (0.0.0.0) to accept connections from mobile devices
if (require.main === module) {
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 PennyLog API server running on port ${PORT}`);
    console.log(`📱 Local network access: http://192.168.235.69:${PORT}`);
    console.log(`🔗 Test health: http://localhost:${PORT}/health`);
  });

  server.on('error', (error) => {
    console.error('❌ Server error:', error);
    if (error.code === 'EADDRINUSE') {
      console.log(`Port ${PORT} is already in use`);
    }
  });
}

module.exports = app;
