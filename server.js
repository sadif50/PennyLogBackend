const express = require('express');
const cors = require('cors');
const { pool, initDB } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize database on startup
initDB().catch(console.error);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'PennyLog API is running' });
});

// Get all expenses
app.get('/api/expenses', async (req, res) => {
  try {
    const userId = req.query.userId || 'default_user';
    const result = await pool.query(
      'SELECT * FROM expenses WHERE user_id = $1 ORDER BY date DESC',
      [userId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching expenses:', error);
    res.status(500).json({ error: 'Failed to fetch expenses' });
  }
});

// Get single expense
app.get('/api/expenses/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.query.userId || 'default_user';
    const result = await pool.query(
      'SELECT * FROM expenses WHERE id = $1 AND user_id = $2',
      [id, userId]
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

// Create expense
app.post('/api/expenses', async (req, res) => {
  try {
    const { id, title, amount, category, date, note, createdAt } = req.body;
    const userId = req.body.userId || 'default_user';
    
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
      [id, title, amount, category, date, note, createdAt, userId]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error creating expense:', error);
    res.status(500).json({ error: 'Failed to create expense' });
  }
});

// Update expense
app.put('/api/expenses/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { title, amount, category, date, note } = req.body;
    const userId = req.body.userId || 'default_user';
    
    const result = await pool.query(
      `UPDATE expenses 
       SET title = $1, amount = $2, category = $3, date = $4, note = $5, updated_at = CURRENT_TIMESTAMP
       WHERE id = $6 AND user_id = $7
       RETURNING *`,
      [title, amount, category, date, note, id, userId]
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

// Delete expense
app.delete('/api/expenses/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.query.userId || 'default_user';
    
    const result = await pool.query(
      'DELETE FROM expenses WHERE id = $1 AND user_id = $2 RETURNING *',
      [id, userId]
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

// Bulk sync endpoint
app.post('/api/expenses/sync', async (req, res) => {
  try {
    const { expenses } = req.body;
    const userId = req.body.userId || 'default_user';
    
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
            expense.createdAt,
            userId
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
    console.error('Error syncing expenses:', error);
    res.status(500).json({ error: 'Failed to sync expenses' });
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
