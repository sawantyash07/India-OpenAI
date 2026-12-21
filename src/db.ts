import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (_db) return _db;

  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  const db = new DatabaseSync(config.dbPath);

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initSchema(db);
  _db = db;
  return db;
}

export function resetDbForTests(dbPath: string): DatabaseSync {
  if (_db) {
    try {
      _db.close();
    } catch {
      // ignore
    }
    _db = null;
  }
  config.dbPath = dbPath;
  return getDb();
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT 'Bengaluru',
      address TEXT NOT NULL DEFAULT 'MG Road, Indiranagar, Bengaluru 560038',
      lat REAL NOT NULL DEFAULT 12.9716,
      lng REAL NOT NULL DEFAULT 77.5946,
      diet TEXT NOT NULL DEFAULT 'veg' CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
      allergens_json TEXT NOT NULL DEFAULT '[]',
      default_budget INTEGER NOT NULL DEFAULT 500,
      is_eval INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      description TEXT NOT NULL,
      description_sanitized TEXT NOT NULL,
      injection_detected INTEGER NOT NULL DEFAULT 0,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      rating REAL NOT NULL,
      open_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 1,
      price_band INTEGER NOT NULL DEFAULT 2
    );

    CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
    CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);

    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      veg_type TEXT NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
      jain_friendly INTEGER NOT NULL DEFAULT 0,
      spice_level INTEGER NOT NULL DEFAULT 1,
      allergens_json TEXT NOT NULL DEFAULT '[]',
      price INTEGER NOT NULL,
      prep_minutes INTEGER NOT NULL,
      rating REAL NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);
    CREATE INDEX IF NOT EXISTS idx_dishes_price ON dishes(price);
    CREATE INDEX IF NOT EXISTS idx_dishes_veg ON dishes(veg_type);

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      added_by TEXT NOT NULL DEFAULT 'You',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, dish_id, added_by)
    );

    CREATE INDEX IF NOT EXISTS idx_cart_user ON cart_items(user_id);

    CREATE TABLE IF NOT EXISTS order_confirmations (
      confirmation_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cart_hash TEXT NOT NULL,
      items_snapshot_json TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      taxes INTEGER NOT NULL,
      total INTEGER NOT NULL,
      eta_minutes INTEGER NOT NULL,
      delivery_address TEXT NOT NULL,
      requires_high_value_confirm INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_conf_user ON order_confirmations(user_id);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      confirmation_id TEXT,
      restaurant_ids_json TEXT NOT NULL,
      restaurant_names_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      taxes INTEGER NOT NULL,
      total INTEGER NOT NULL,
      delivery_address TEXT NOT NULL,
      eta_minutes INTEGER NOT NULL,
      items_json TEXT NOT NULL,
      status_history_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      cancelled_reason TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      tool_calls_json TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id);

    CREATE TABLE IF NOT EXISTS group_orders (
      code TEXT PRIMARY KEY,
      host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      city TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guardrail_events (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      rule TEXT NOT NULL,
      source TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}
