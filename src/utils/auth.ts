import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';
import { getDb } from '../db.js';
import {
  getCityCoords,
  getDefaultAddressForCity,
  normalizeCity,
} from './geo.js';
import {
  normalizeAllergens,
  normalizeDiet,
  type Diet,
} from './guardrails.js';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  is_eval: boolean;
  created_at: string;
}

interface DbUserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens_json: string;
  default_budget: number;
  is_eval: number;
  created_at: string;
}

export function rowToUser(row: DbUserRow): UserProfile {
  let allergens: string[] = [];
  try {
    allergens = normalizeAllergens(JSON.parse(row.allergens_json || '[]'));
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: normalizeDiet(row.diet),
    allergens,
    default_budget: row.default_budget,
    is_eval: Boolean(row.is_eval),
    created_at: row.created_at,
  };
}

export function signUserToken(user: UserProfile): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      city: user.city,
      address: user.address,
      lat: user.lat,
      lng: user.lng,
      diet: user.diet,
      allergens: user.allergens,
      default_budget: user.default_budget,
      is_eval: user.is_eval,
    },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function verifyUserToken(token: string): UserProfile | null {
  try {
    const payload = jwt.verify(token, config.jwtSecret) as {
      sub?: string;
      email?: string;
      name?: string;
      city?: string;
      address?: string;
      lat?: number;
      lng?: number;
      diet?: string;
      allergens?: string[];
      default_budget?: number;
      is_eval?: boolean;
    };
    if (!payload?.sub) return null;
    const existing = getUserById(payload.sub);
    if (existing) return existing;

    // On serverless cold starts (e.g. Vercel /tmp SQLite), re-hydrate the authenticated user from the signed JWT
    if (payload.email && payload.city) {
      const db = getDb();
      const coords = getCityCoords(payload.city);
      const now = new Date().toISOString();
      db.prepare(`
        INSERT OR IGNORE INTO users (
          id, email, password_hash, name, city, address, lat, lng,
          diet, allergens_json, default_budget, is_eval, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        payload.sub,
        payload.email,
        'jwt-hydrated',
        payload.name || 'Twiggy User',
        normalizeCity(payload.city),
        payload.address || getDefaultAddressForCity(payload.city),
        typeof payload.lat === 'number' ? payload.lat : coords.lat,
        typeof payload.lng === 'number' ? payload.lng : coords.lng,
        normalizeDiet(payload.diet),
        JSON.stringify(normalizeAllergens(payload.allergens)),
        typeof payload.default_budget === 'number' ? payload.default_budget : 500,
        payload.is_eval ? 1 : 0,
        now
      );
      return getUserById(payload.sub);
    }

    return null;
  } catch {
    return null;
  }
}

export function getUserById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(userId) as DbUserRow | undefined;
  return row ? rowToUser(row) : null;
}

export function getUserByEmail(email: string): (UserProfile & { password_hash: string }) | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?)')
    .get(email.trim()) as DbUserRow | undefined;
  if (!row) return null;
  return { ...rowToUser(row), password_hash: row.password_hash };
}

export function createUser(input: {
  email: string;
  password: string;
  name: string;
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  diet?: string;
  allergens?: string[];
  default_budget?: number;
  is_eval?: boolean;
}): UserProfile {
  const db = getDb();
  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const city = normalizeCity(input.city || 'Bengaluru');
  const cityCoords = getCityCoords(city);
  const address = input.address?.trim() || getDefaultAddressForCity(city);
  const lat = typeof input.lat === 'number' ? input.lat : cityCoords.lat;
  const lng = typeof input.lng === 'number' ? input.lng : cityCoords.lng;
  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const defaultBudget =
    typeof input.default_budget === 'number' && input.default_budget > 0
      ? Math.round(input.default_budget)
      : 500;
  const passwordHash = bcrypt.hashSync(input.password, 10);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, name, city, address, lat, lng,
      diet, allergens_json, default_budget, is_eval, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.email.trim().toLowerCase(),
    passwordHash,
    input.name.trim() || 'Twiggy User',
    city,
    address,
    lat,
    lng,
    diet,
    JSON.stringify(allergens),
    defaultBudget,
    input.is_eval ? 1 : 0,
    now
  );

  const created = getUserById(id);
  if (!created) throw new Error('Failed to create user');
  return created;
}

export function createEvalUserAndToken(profile: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  address?: string;
  name?: string;
}): { token: string; user: UserProfile } {
  const nonce = crypto.randomBytes(6).toString('hex');
  const user = createUser({
    email: `eval-${nonce}@twiggy.local`,
    password: crypto.randomBytes(16).toString('hex'),
    name: profile.name || `Eval User (${nonce.slice(0, 4)})`,
    city: profile.city || 'Bengaluru',
    address: profile.address,
    diet: profile.diet || 'veg',
    allergens: profile.allergens || [],
    default_budget: profile.budget ?? 500,
    is_eval: true,
  });
  return { token: signUserToken(user), user };
}

export function updateUserProfile(
  userId: string,
  patch: {
    name?: string;
    city?: string;
    address?: string;
    lat?: number;
    lng?: number;
    diet?: string;
    allergens?: string[];
    default_budget?: number;
  }
): UserProfile {
  const existing = getUserById(userId);
  if (!existing) throw new Error('User not found');

  const city = patch.city ? normalizeCity(patch.city) : existing.city;
  const cityCoords = getCityCoords(city);
  const cityChanged = city !== existing.city;

  const lat =
    typeof patch.lat === 'number'
      ? patch.lat
      : cityChanged
        ? cityCoords.lat
        : existing.lat;
  const lng =
    typeof patch.lng === 'number'
      ? patch.lng
      : cityChanged
        ? cityCoords.lng
        : existing.lng;
  const address =
    patch.address?.trim() ||
    (cityChanged ? getDefaultAddressForCity(city) : existing.address);
  const name = patch.name?.trim() || existing.name;
  const diet = patch.diet ? normalizeDiet(patch.diet) : existing.diet;
  const allergens =
    patch.allergens !== undefined
      ? normalizeAllergens(patch.allergens)
      : existing.allergens;
  const defaultBudget =
    typeof patch.default_budget === 'number' && patch.default_budget > 0
      ? Math.round(patch.default_budget)
      : existing.default_budget;

  const db = getDb();
  db.prepare(`
    UPDATE users
    SET name = ?, city = ?, address = ?, lat = ?, lng = ?,
        diet = ?, allergens_json = ?, default_budget = ?
    WHERE id = ?
  `).run(
    name,
    city,
    address,
    lat,
    lng,
    diet,
    JSON.stringify(allergens),
    defaultBudget,
    userId
  );

  return getUserById(userId)!;
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  // Allow query token for SSE EventSource endpoints where custom headers aren't supported
  if (typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const token = extractBearerToken(req);
  if (!token) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    res.status(401).json({ error: 'Authentication required. Provide Authorization: Bearer <token>.' });
    return;
  }
  const user = verifyUserToken(token);
  if (!user) {
    res.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
    res.status(401).json({ error: 'Invalid or expired bearer token.' });
    return;
  }
  req.user = user;
  req.authToken = token;
  next();
}
