import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("stock.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS executives (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    unit TEXT DEFAULT 'pcs'
  );

  CREATE TABLE IF NOT EXISTS stock_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    executive_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    opening_stock REAL DEFAULT 0,
    received_qty REAL DEFAULT 0,
    sales_qty REAL DEFAULT 0,
    closing_stock REAL DEFAULT 0,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (executive_id) REFERENCES executives(id),
    FOREIGN KEY (product_id) REFERENCES products(id)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

// Seed initial data if empty
const execCount = db.prepare("SELECT COUNT(*) as count FROM executives").get() as { count: number };
if (execCount.count === 0) {
  const insertExec = db.prepare("INSERT INTO executives (name) VALUES (?)");
  ["Executive 1", "Executive 2", "Executive 3", "Executive 4", "Executive 5", "Executive 6"].forEach(name => insertExec.run(name));
}

const prodCount = db.prepare("SELECT COUNT(*) as count FROM products").get() as { count: number };
if (prodCount.count === 0) {
  const insertProd = db.prepare("INSERT INTO products (name) VALUES (?)");
  ["Product 1", "Product 2", "Product 3", "Product 4", "Product 5", "Product 6", "Product 7", "Product 8", "Product 9", "Product 10"].forEach(name => insertProd.run(name));
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/executives", (req, res) => {
    const rows = db.prepare("SELECT * FROM executives").all();
    res.json(rows);
  });

  app.post("/api/executives", (req, res) => {
    const { name } = req.body;
    const info = db.prepare("INSERT INTO executives (name) VALUES (?)").run(name);
    res.json({ id: info.lastInsertRowid, name });
  });

  app.delete("/api/executives/:id", (req, res) => {
    db.prepare("DELETE FROM executives WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  app.put("/api/executives/:id", (req, res) => {
    const { name } = req.body;
    db.prepare("UPDATE executives SET name = ? WHERE id = ?").run(name, req.params.id);
    res.json({ success: true });
  });

  app.get("/api/products", (req, res) => {
    const rows = db.prepare("SELECT * FROM products").all();
    res.json(rows);
  });

  app.post("/api/products", (req, res) => {
    const { name, unit } = req.body;
    const info = db.prepare("INSERT INTO products (name, unit) VALUES (?, ?)").run(name, unit || 'pcs');
    res.json({ id: info.lastInsertRowid, name, unit });
  });

  app.delete("/api/products/:id", (req, res) => {
    db.prepare("DELETE FROM products WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  app.put("/api/products/:id", (req, res) => {
    const { name, unit } = req.body;
    db.prepare("UPDATE products SET name = ?, unit = ? WHERE id = ?").run(name, unit || 'pcs', req.params.id);
    res.json({ success: true });
  });

  app.get("/api/stock/:date", (req, res) => {
    const rows = db.prepare("SELECT * FROM stock_entries WHERE date = ?").all(req.params.date);
    res.json(rows);
  });

  app.post("/api/stock", (req, res) => {
    const entries = req.body; // Array of entries
    
    const transaction = db.transaction((data) => {
      for (const entry of data) {
        // Check if exists
        const existing = db.prepare("SELECT id FROM stock_entries WHERE date = ? AND executive_id = ? AND product_id = ?")
          .get(entry.date, entry.executive_id, entry.product_id) as { id: number } | undefined;
        
        if (existing) {
          db.prepare("UPDATE stock_entries SET received_qty = ?, sales_qty = ?, closing_stock = ? WHERE id = ?")
            .run(entry.received_qty, entry.sales_qty, entry.closing_stock, existing.id);
        } else {
          db.prepare("INSERT INTO stock_entries (date, executive_id, product_id, opening_stock, received_qty, sales_qty, closing_stock) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .run(entry.date, entry.executive_id, entry.product_id, entry.opening_stock, entry.received_qty, entry.sales_qty, entry.closing_stock);
        }
      }
    });

    transaction(entries);
    res.json({ success: true });
  });

  // Helper to get opening stock (yesterday's closing)
  app.get("/api/opening-stock/:date", (req, res) => {
    const { date } = req.params;
    // Simple logic: find the most recent closing stock before this date
    const rows = db.prepare(`
      SELECT s1.executive_id, s1.product_id, s1.closing_stock as opening_stock
      FROM stock_entries s1
      WHERE s1.date < ?
      AND s1.date = (SELECT MAX(date) FROM stock_entries WHERE date < ?)
    `).all(date, date);
    res.json(rows);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
