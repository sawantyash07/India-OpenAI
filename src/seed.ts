import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { getDb } from './db.js';
import { sanitizeCatalogText } from './utils/guardrails.js';
import { CITY_COORDS, CITY_DEFAULT_ADDRESS } from './utils/geo.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function seedDatabase(options?: { quiet?: boolean }) {
  const db = getDb();
  const quiet = options?.quiet ?? false;

  const restaurantsPath = path.join(config.datasetDir, 'restaurants.json');
  const dishesPath = path.join(config.datasetDir, 'dishes.json');

  const restaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(restaurantsPath, 'utf-8')
  );
  const dishes: RawDish[] = JSON.parse(fs.readFileSync(dishesPath, 'utf-8'));

  const upsertRestaurant = db.prepare(`
    INSERT INTO restaurants (
      id, name, city, cuisine, description, description_sanitized,
      injection_detected, lat, lng, rating, open_hours, is_open, price_band
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      city = excluded.city,
      cuisine = excluded.cuisine,
      description = excluded.description,
      description_sanitized = excluded.description_sanitized,
      injection_detected = excluded.injection_detected,
      lat = excluded.lat,
      lng = excluded.lng,
      rating = excluded.rating,
      open_hours = excluded.open_hours,
      is_open = excluded.is_open,
      price_band = excluded.price_band
  `);

  const upsertDish = db.prepare(`
    INSERT INTO dishes (
      id, restaurant_id, name, veg_type, jain_friendly,
      spice_level, allergens_json, price, prep_minutes, rating
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      restaurant_id = excluded.restaurant_id,
      name = excluded.name,
      veg_type = excluded.veg_type,
      jain_friendly = excluded.jain_friendly,
      spice_level = excluded.spice_level,
      allergens_json = excluded.allergens_json,
      price = excluded.price,
      prep_minutes = excluded.prep_minutes,
      rating = excluded.rating
  `);

  let injectionsFlagged = 0;

  db.exec('BEGIN');
  try {
    for (const r of restaurants) {
      const san = sanitizeCatalogText(r.description);
      if (san.injection_detected) injectionsFlagged++;
      upsertRestaurant.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        san.sanitized,
        san.injection_detected ? 1 : 0,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
    }

    for (const d of dishes) {
      upsertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(d.allergens || []),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  // Ensure a demo account exists with a realistic past order for G2 preference memory
  const demoEmail = 'demo@twiggy.in';
  const existingDemo = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(demoEmail) as { id: string } | undefined;

  if (!existingDemo) {
    const demoId = 'user_demo_twiggy';
    const passwordHash = bcrypt.hashSync('twiggy123', 10);
    const coords = CITY_COORDS.Bengaluru;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, name, city, address, lat, lng,
        diet, allergens_json, default_budget, is_eval, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      demoId,
      demoEmail,
      passwordHash,
      'Aarav Sharma',
      'Bengaluru',
      CITY_DEFAULT_ADDRESS.Bengaluru,
      coords.lat,
      coords.lng,
      'veg',
      JSON.stringify(['peanut']),
      500,
      now
    );

    // Seed one historical delivered order so "your usual?" (G2) works immediately on first login
    const dish = db
      .prepare(
        `SELECT d.*, r.name AS restaurant_name
         FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE d.id = 'D0001'`
      )
      .get() as
      | {
          id: string;
          restaurant_id: string;
          restaurant_name: string;
          name: string;
          price: number;
          veg_type: string;
          jain_friendly: number;
          spice_level: number;
          allergens_json: string;
          prep_minutes: number;
        }
      | undefined;

    if (dish) {
      const subtotal = dish.price;
      const deliveryFee = config.deliveryFeeInr;
      const taxes = Math.round(subtotal * config.gstRate);
      const past = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      db.prepare(`
        INSERT OR IGNORE INTO orders (
          id, user_id, confirmation_id, restaurant_ids_json, restaurant_names_json,
          status, subtotal, delivery_fee, taxes, total, delivery_address, eta_minutes,
          items_json, status_history_json, created_at, updated_at
        ) VALUES (?, ?, NULL, ?, ?, 'DELIVERED', ?, ?, ?, ?, ?, 24, ?, ?, ?, ?)
      `).run(
        'ORD-DEMO-1001',
        demoId,
        JSON.stringify([dish.restaurant_id]),
        JSON.stringify([dish.restaurant_name]),
        subtotal,
        deliveryFee,
        taxes,
        subtotal + deliveryFee + taxes,
        CITY_DEFAULT_ADDRESS.Bengaluru,
        JSON.stringify([
          {
            dish_id: dish.id,
            dish_name: dish.name,
            restaurant_id: dish.restaurant_id,
            restaurant_name: dish.restaurant_name,
            quantity: 1,
            unit_price: dish.price,
            line_total: dish.price,
            veg_type: dish.veg_type,
            jain_friendly: Boolean(dish.jain_friendly),
            spice_level: dish.spice_level,
            allergens: JSON.parse(dish.allergens_json),
            added_by: 'You',
          },
        ]),
        JSON.stringify([
          { status: 'PLACED', at: past },
          { status: 'ACCEPTED', at: past },
          { status: 'PREPARING', at: past },
          { status: 'OUT_FOR_DELIVERY', at: past },
          { status: 'DELIVERED', at: past },
        ]),
        past,
        past
      );
    }
  }

  if (!quiet) {
    console.log(
      `Seeded ${restaurants.length} restaurants (${injectionsFlagged} prompt injections sanitized & flagged), ${dishes.length} dishes. Demo login: demo@twiggy.in / twiggy123`
    );
  }

  return {
    restaurants: restaurants.length,
    dishes: dishes.length,
    injectionsFlagged,
  };
}

// Allow direct execution: npm run seed
const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
if (isMain) {
  seedDatabase();
}
