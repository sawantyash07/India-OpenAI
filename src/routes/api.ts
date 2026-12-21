import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { getDb } from '../db.js';
import {
  createEvalUserAndToken,
  createUser,
  getUserByEmail,
  requireAuth,
  signUserToken,
  updateUserProfile,
  verifyPassword,
  type AuthenticatedRequest,
} from '../utils/auth.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  CommerceError,
  createGroupOrder,
  getGroupOrder,
  getMenu,
  getRecentGuardrailEvents,
  getTimeOfDayContext,
  getUsualOrderSummary,
  listAllRestaurantsRaw,
  listOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from '../services/commerce.js';
import { orderSimulator } from '../services/simulator.js';
import { runGenieTurn, type ChatTurnMessage } from '../agent/genie.js';
import { config } from '../config.js';

export const apiRouter = Router();

function sendError(res: Response, err: unknown) {
  if (err instanceof CommerceError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      details: err.details || {},
    });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: 'Validation error',
      issues: err.issues,
    });
    return;
  }
  console.error('API Error:', err);
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Internal server error',
  });
}

// ==========================================
// Health & Metadata
// ==========================================
apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'twiggy-genie',
    mcp_endpoint: '/mcp',
    llm_provider: config.llm.provider,
    llm_model: config.llm.model,
    high_value_threshold_inr: config.highValueThresholdInr,
  });
});

// ==========================================
// Required Evaluation Token Contract
// POST /api/eval/token
// ==========================================
const evalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default('Bengaluru'),
  budget: z.number().positive().optional().default(500),
  address: z.string().optional(),
  name: z.string().optional(),
});

apiRouter.post('/eval/token', (req, res) => {
  try {
    const parsed = evalTokenSchema.parse(req.body || {});
    const { token, user } = createEvalUserAndToken(parsed);
    res.status(201).json({
      token,
      user: {
        id: user.id,
        diet: user.diet,
        allergens: user.allergens,
        city: user.city,
        address: user.address,
        default_budget: user.default_budget,
      },
      mcp_url: `${req.protocol}://${req.get('host')}/mcp`,
    });
  } catch (err) {
    sendError(res, err);
  }
});

// ==========================================
// Auth & Profile (M1)
// ==========================================
const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).max(80),
  city: z.string().optional().default('Bengaluru'),
  address: z.string().optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  default_budget: z.number().positive().optional().default(500),
});

apiRouter.post('/auth/signup', (req, res) => {
  try {
    const parsed = signupSchema.parse(req.body);
    const existing = getUserByEmail(parsed.email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const user = createUser(parsed);
    const token = signUserToken(user);
    res.status(201).json({ token, user });
  } catch (err) {
    sendError(res, err);
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

apiRouter.post('/auth/login', (req, res) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const found = getUserByEmail(parsed.email);
    if (!found || !verifyPassword(parsed.password, found.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const { password_hash: _ph, ...user } = found;
    const token = signUserToken(user);
    res.json({ token, user });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const user = req.user!;
    res.json({
      user,
      usual: getUsualOrderSummary(user),
      time_context: getTimeOfDayContext(),
      guardrail_events: getRecentGuardrailEvents(user.id, 15),
    });
  } catch (err) {
    sendError(res, err);
  }
});

const profileUpdateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  city: z.string().optional(),
  address: z.string().min(4).max(200).optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().positive().max(100000).optional(),
});

apiRouter.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const parsed = profileUpdateSchema.parse(req.body);
    const user = updateUserProfile(req.user!.id, parsed);
    res.json({ user, cart: viewCart(user) });
  } catch (err) {
    sendError(res, err);
  }
});

// ==========================================
// Restaurants & Menus (M2)
// ==========================================
apiRouter.get('/restaurants', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = searchRestaurants(req.user!, {
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice ? Number(q.max_spice) : undefined,
      open_only: q.open_only === 'true',
      limit: q.limit ? Number(q.limit) : 25,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/catalog/all', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : req.user!.city;
    const cuisine = typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined;
    const openOnly = req.query.open_only === 'true';
    res.json({
      restaurants: listAllRestaurantsRaw({ city, cuisine, open_only: openOnly }),
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/restaurants/:id/menu', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = getMenu(req.user!, String(req.params.id), {
      query: typeof q.query === 'string' ? q.query : undefined,
      safe_only: q.safe_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice ? Number(q.max_spice) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// ==========================================
// Cart (M2 + M5)
// ==========================================
apiRouter.get('/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(viewCart(req.user!));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/cart/items', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const parsed = z
      .object({
        dish_id: z.string().min(1),
        quantity: z.number().int().min(1).max(50).optional().default(1),
      })
      .parse(req.body);
    res.status(201).json(addToCart(req.user!, parsed.dish_id, parsed.quantity));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.patch('/cart/items/:dishId', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const parsed = z
      .object({ quantity: z.number().int().min(0).max(50) })
      .parse(req.body);
    res.json({ cart: updateCartItem(req.user!, String(req.params.dishId), parsed.quantity) });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json({ cart: clearCart(req.user!) });
  } catch (err) {
    sendError(res, err);
  }
});

// ==========================================
// Orders & Lifecycle Simulator (M2 + G3)
// ==========================================
apiRouter.post('/orders/preview', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const deliveryAddress =
      typeof req.body?.delivery_address === 'string'
        ? req.body.delivery_address
        : undefined;
    res.json(previewOrder(req.user!, deliveryAddress));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const parsed = z
      .object({
        confirmation_id: z.string().optional(),
        confirm_high_value: z.boolean().optional(),
        delivery_address: z.string().optional(),
      })
      .parse(req.body || {});
    const order = placeOrder(req.user!, parsed);
    res.status(201).json(order);
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json({
      orders: listOrders(req.user!, 25),
      usual: getUsualOrderSummary(req.user!),
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(trackOrder(req.user!, String(req.params.id)));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const reason =
      typeof req.body?.reason === 'string' ? req.body.reason : 'Cancelled by user';
    res.json(cancelOrder(req.user!, String(req.params.id), reason));
  } catch (err) {
    sendError(res, err);
  }
});

// Optional fast-forward endpoint for demos
apiRouter.post('/orders/:id/advance', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const order = trackOrder(req.user!, String(req.params.id));
    orderSimulator.advance(order.id);
    res.json(trackOrder(req.user!, order.id));
  } catch (err) {
    sendError(res, err);
  }
});

// G3: Live order tracking SSE stream (per user, all active order updates)
apiRouter.get('/orders/stream/live', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const onUpdate = (evt: unknown) => {
    res.write(`event: order_update\ndata: ${JSON.stringify(evt)}\n\n`);
  };
  orderSimulator.on(`user:${user.id}`, onUpdate);

  const keepalive = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(keepalive);
    orderSimulator.off(`user:${user.id}`, onUpdate);
  });
});

// ==========================================
// Chat History & Streaming Genie Agent (M4 + G1)
// ==========================================
apiRouter.get('/chat/history', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        'SELECT id, role, content, tool_calls_json, metadata_json, created_at FROM chat_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 100'
      )
      .all(req.user!.id) as unknown as Array<Record<string, unknown>>;

    res.json({
      messages: rows.map((r) => ({
        id: String(r.id),
        role: String(r.role),
        content: String(r.content),
        tool_calls: r.tool_calls_json ? JSON.parse(String(r.tool_calls_json)) : [],
        metadata: r.metadata_json ? JSON.parse(String(r.metadata_json)) : {},
        created_at: String(r.created_at),
      })),
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/chat/history', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const db = getDb();
    db.prepare('DELETE FROM chat_messages WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const message =
    typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const stream = req.headers.accept?.includes('text/event-stream') || req.body?.stream !== false;
  const db = getDb();

  // Load recent conversation history for multi-turn memory
  const histRows = db
    .prepare(
      'SELECT role, content FROM chat_messages WHERE user_id = ? ORDER BY created_at DESC LIMIT 14'
    )
    .all(user.id) as unknown as Array<{ role: 'user' | 'assistant'; content: string }>;
  const history: ChatTurnMessage[] = histRows.reverse();

  // Persist user message
  const nowUser = new Date().toISOString();
  db.prepare(`
    INSERT INTO chat_messages (id, user_id, role, content, tool_calls_json, metadata_json, created_at)
    VALUES (?, ?, 'user', ?, NULL, NULL, ?)
  `).run(`msg_${crypto.randomUUID().slice(0, 12)}`, user.id, message, nowUser);

  if (stream) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
  }

  const writeEvent = (event: string, data: unknown) => {
    if (!stream || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await runGenieTurn({
      user,
      authToken: req.authToken!,
      history,
      message,
      onEvent: (evt) => writeEvent(evt.type, evt.data),
      allowStreaming: stream,
    });

    // Persist assistant turn
    db.prepare(`
      INSERT INTO chat_messages (id, user_id, role, content, tool_calls_json, metadata_json, created_at)
      VALUES (?, ?, 'assistant', ?, ?, ?, ?)
    `).run(
      `msg_${crypto.randomUUID().slice(0, 12)}`,
      user.id,
      result.reply,
      JSON.stringify(result.tool_calls),
      JSON.stringify({
        placed_order_id: result.placed_order_id,
        preview_confirmation_id: result.preview_confirmation_id,
        requires_high_value_confirm: result.requires_high_value_confirm,
        provider: result.provider,
        model: result.model,
        cost_usd: result.cost_usd,
        latency_ms: result.latency_ms,
      }),
      new Date().toISOString()
    );

    if (stream) {
      res.end();
    } else {
      res.json(result);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Agent error';
    console.error('Chat agent error:', msg);
    if (stream) {
      writeEvent('error', { message: msg });
      res.end();
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

// ==========================================
// Bonus: Shared Group Orders
// ==========================================
apiRouter.post('/groups', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title : 'Team Food Order';
    const group = createGroupOrder(req.user!, title);
    res.status(201).json({
      ...group,
      share_url: `${req.protocol}://${req.get('host')}${group.share_path}`,
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/groups/:code', (req, res) => {
  try {
    const group = getGroupOrder(String(req.params.code));
    const safeRestaurants = searchRestaurants(group.hostUser, {
      city: group.city,
      open_only: true,
      limit: 12,
    });
    res.json({
      code: group.code,
      title: group.title,
      city: group.city,
      host_name: group.host_name,
      host_diet: group.host_diet,
      host_allergens: group.host_allergens,
      expires_at: group.expires_at,
      cart: group.cart,
      restaurants: safeRestaurants.restaurants,
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/groups/:code/items', (req, res) => {
  try {
    const parsed = z
      .object({
        dish_id: z.string().min(1),
        quantity: z.number().int().min(1).max(20).optional().default(1),
        friend_name: z.string().min(1).max(40),
      })
      .parse(req.body);
    const group = getGroupOrder(String(req.params.code));
    // Hard safety guardrails apply using the host's diet & allergen profile!
    const result = addToCart(
      group.hostUser,
      parsed.dish_id,
      parsed.quantity,
      parsed.friend_name
    );
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});
