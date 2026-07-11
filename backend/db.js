import sqlite3 from 'sqlite3';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = join(__dirname, 'database.sqlite');

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error connecting to SQLite database:', err.message);
  } else {
    console.log('Connected to SQLite database at:', dbPath);
  }
});

// Initialize database schema
db.serialize(() => {
  // Plans table
  db.run(`
    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day_description TEXT,
      diet_type TEXT,
      budget_limit REAL,
      breakfast_title TEXT,
      breakfast_instructions TEXT, -- Store JSON string of instructions array
      lunch_title TEXT,
      lunch_instructions TEXT,     -- Store JSON string of instructions array
      dinner_title TEXT,
      dinner_instructions TEXT,    -- Store JSON string of instructions array
      total_cost REAL,
      is_feasible INTEGER,          -- 0 or 1
      feasibility_explanation TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Groceries table
  db.run(`
    CREATE TABLE IF NOT EXISTS groceries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER,
      item_name TEXT,
      quantity TEXT,
      estimated_cost REAL,
      image_path TEXT,
      is_purchased INTEGER DEFAULT 0, -- 0 or 1
      FOREIGN KEY (plan_id) REFERENCES plans (id) ON DELETE CASCADE
    )
  `);

  // Substitutions table
  db.run(`
    CREATE TABLE IF NOT EXISTS substitutions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER,
      original_item TEXT,
      substituted_item TEXT,
      reason TEXT,
      FOREIGN KEY (plan_id) REFERENCES plans (id) ON DELETE CASCADE
    )
  `);
});

// Helper functions for database operations wrapped in promises
export const runQuery = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) {
        reject(err);
      } else {
        resolve({ id: this.lastID, changes: this.changes });
      }
    });
  });
};

export const getQuery = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
      } else {
        resolve(row);
      }
    });
  });
};

export const allQuery = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows);
      }
    });
  });
};

export default db;
