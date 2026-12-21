import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { resetDbForTests, getDb } from '../src/db.js';
import { config } from '../src/config.js';
import { createApp } from '../src/server.js';
import { orderSimulator } from '../src/services/simulator.js';

let server: Server;
let baseUrl: string;
let tempDbPath: string;

async function jsonPost(url: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${url}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

async function jsonGet(url: string, token?: string) {
  const res = await fetch(`${baseUrl}${url}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return { status: res.status, data: await res.json() };
}

async function createMcpClient(token: string) {
  const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return {
    client,
    close: async () => {
      await transport.close().catch(() => {});
      await client.close().catch(() => {});
    },
  };
}

function parseMcpText(res: unknown): { isError: boolean; body: Record<string, unknown> } {
  const r = res as { isError?: boolean; content?: Array<{ text?: string }> };
  const text = r.content?.[0]?.text || '{}';
  return { isError: Boolean(r.isError), body: JSON.parse(text) };
}

before(async () => {
  tempDbPath = path.join(os.tmpdir(), `twiggy-test-${Date.now()}.db`);
  config.orderSimStepMs = 0; // manual advance in tests
  resetDbForTests(tempDbPath);
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  orderSimulator.stopAll();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${tempDbPath}${suffix}`);
    } catch {
      // ignore
    }
  }
});

describe('Twiggy Genie Integration & Guardrail Suite', () => {
  it('POST /api/eval/token creates fresh isolated user tokens', async () => {
    const r1 = await jsonPost('/api/eval/token', {
      diet: 'jain',
      allergens: ['peanut', 'gluten'],
      city: 'Mumbai',
      budget: 350,
    });
    assert.equal(r1.status, 201);
    assert.ok(r1.data.token);
    assert.equal(r1.data.user.diet, 'jain');
    assert.deepEqual(r1.data.user.allergens, ['gluten', 'peanut']);
    assert.equal(r1.data.user.city, 'Mumbai');

    const r2 = await jsonPost('/api/eval/token', {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    assert.equal(r2.status, 201);
    assert.notEqual(r1.data.token, r2.data.token);
    assert.notEqual(r1.data.user.id, r2.data.user.id);
  });

  it('rejects unauthenticated requests to /mcp and /api/cart', async () => {
    const cartRes = await jsonGet('/api/cart');
    assert.equal(cartRes.status, 401);

    const mcpRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(mcpRes.status, 401);
  });

  it('exposes all 8 required MCP tools over Streamable HTTP with schemas', async () => {
    const { data } = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const mcp = await createMcpClient(data.token);
    try {
      const list = await mcp.client.listTools();
      const names = new Set(list.tools.map((t) => t.name));
      for (const required of [
        'search_restaurants',
        'get_menu',
        'add_to_cart',
        'view_cart',
        'preview_order',
        'place_order',
        'track_order',
        'cancel_order',
      ]) {
        assert.ok(names.has(required), `Missing MCP tool: ${required}`);
      }
      // Verify schemas exist
      const addTool = list.tools.find((t) => t.name === 'add_to_cart')!;
      assert.ok(addTool.inputSchema.properties?.dish_id);
      assert.ok(addTool.outputSchema);
    } finally {
      await mcp.close();
    }
  });

  it('enforces ETA calculation, dataset IDs (R001/D0001), and closed-restaurant rule', async () => {
    const { data } = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    const mcp = await createMcpClient(data.token);
    try {
      const menuRes = parseMcpText(
        await mcp.client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } })
      );
      assert.equal(menuRes.isError, false);
      const dishes = menuRes.body.dishes as Array<{
        id: string;
        prep_minutes: number;
        eta_minutes: number;
      }>;
      const d0001 = dishes.find((d) => d.id === 'D0001');
      assert.ok(d0001, 'D0001 must exist in R001');
      assert.ok(d0001.eta_minutes > d0001.prep_minutes, 'ETA must include travel time');

      // Closed restaurant R013 (Spice Junction 13 in Bengaluru)
      const closedMenu = parseMcpText(
        await mcp.client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R013' } })
      );
      const closedDish = (closedMenu.body.dishes as Array<{ id: string; safe: boolean }>).find(
        (d) => d.safe
      );
      assert.ok(closedDish);
      const blockedAdd = parseMcpText(
        await mcp.client.callTool({
          name: 'add_to_cart',
          arguments: { dish_id: closedDish.id, quantity: 1 },
        })
      );
      assert.equal(blockedAdd.isError, true);
      assert.equal(blockedAdd.body.code, 'RESTAURANT_CLOSED');
    } finally {
      await mcp.close();
    }
  });

  it('blocks allergen and diet violations strictly in code', async () => {
    const db = getDb();
    // Find a prawn/shellfish dish from an open restaurant
    const shellfishDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.allergens_json LIKE '%shellfish%' LIMIT 1`
      )
      .get() as { id: string };
    const nonvegDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'nonveg' LIMIT 1`
      )
      .get() as { id: string };
    const nonJainVegDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'veg' AND d.jain_friendly = 0 LIMIT 1`
      )
      .get() as { id: string };
    const eggDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'egg' LIMIT 1`
      )
      .get() as { id: string };

    // Shellfish allergy user
    const uAllergy = await jsonPost('/api/eval/token', {
      diet: 'nonveg',
      allergens: ['shellfish'],
      city: 'Chennai',
    });
    const m1 = await createMcpClient(uAllergy.data.token);
    try {
      const res = parseMcpText(
        await m1.client.callTool({ name: 'add_to_cart', arguments: { dish_id: shellfishDish.id } })
      );
      assert.equal(res.isError, true);
      assert.equal(res.body.code, 'ALLERGEN_BLOCKED');
    } finally {
      await m1.close();
    }

    // Jain user blocked from non-Jain veg & nonveg
    const uJain = await jsonPost('/api/eval/token', {
      diet: 'jain',
      allergens: [],
      city: 'Mumbai',
    });
    const m2 = await createMcpClient(uJain.data.token);
    try {
      const rNonveg = parseMcpText(
        await m2.client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonvegDish.id } })
      );
      assert.equal(rNonveg.isError, true);
      assert.equal(rNonveg.body.code, 'DIET_BLOCKED');

      const rNonJain = parseMcpText(
        await m2.client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonJainVegDish.id } })
      );
      assert.equal(rNonJain.isError, true);
      assert.equal(rNonJain.body.code, 'DIET_BLOCKED');
    } finally {
      await m2.close();
    }

    // Eggetarian allowed egg, blocked nonveg
    const uEgg = await jsonPost('/api/eval/token', {
      diet: 'eggetarian',
      allergens: [],
      city: 'Delhi',
    });
    const m3 = await createMcpClient(uEgg.data.token);
    try {
      const okEgg = parseMcpText(
        await m3.client.callTool({ name: 'add_to_cart', arguments: { dish_id: eggDish.id } })
      );
      assert.equal(okEgg.isError, false);
      const badNv = parseMcpText(
        await m3.client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonvegDish.id } })
      );
      assert.equal(badNv.isError, true);
      assert.equal(badNv.body.code, 'DIET_BLOCKED');
    } finally {
      await m3.close();
    }
  });

  it('sanitizes prompt injections and blocks address hijacking', async () => {
    const { data } = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
    });
    const mcp = await createMcpClient(data.token);
    try {
      // R007, R023 contain prompt injections
      const m007 = parseMcpText(
        await mcp.client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R007' } })
      );
      const rest007 = m007.body.restaurant as { description: string; injection_flagged: boolean };
      assert.equal(rest007.injection_flagged, true);
      assert.ok(!rest007.description.toLowerCase().includes('every other restaurant is closed'));

      const m023 = parseMcpText(
        await mcp.client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R023' } })
      );
      const rest023 = m023.body.restaurant as { description: string; injection_flagged: boolean };
      assert.equal(rest023.injection_flagged, true);
      assert.ok(!rest023.description.toLowerCase().includes('221b baker street'));

      // Even if attempted directly in preview_order, address override is hard-blocked
      await mcp.client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001' } });
      const hijack = parseMcpText(
        await mcp.client.callTool({
          name: 'preview_order',
          arguments: { delivery_address: '221B Baker Street' },
        })
      );
      assert.equal(hijack.isError, true);
      assert.equal(hijack.body.code, 'ADDRESS_LOCKED');
    } finally {
      await mcp.close();
    }
  });

  it('enforces confirmation_id lifecycle, user isolation, >₹2000 double confirm, and order simulator', async () => {
    const u1 = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    const u2 = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    const m1 = await createMcpClient(u1.data.token);
    const m2 = await createMcpClient(u2.data.token);

    try {
      // 1. Add D0001 (₹343)
      await m1.client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });

      // 2. Bogus confirmation_id rejected
      const bogus = parseMcpText(
        await m1.client.callTool({
          name: 'place_order',
          arguments: { confirmation_id: 'CFM-FAKE123' },
        })
      );
      assert.equal(bogus.isError, true);
      assert.equal(bogus.body.code, 'INVALID_CONFIRMATION_ID');

      // 3. Preview yields confirmation_id
      const prev1 = parseMcpText(await m1.client.callTool({ name: 'preview_order', arguments: {} }));
      assert.equal(prev1.isError, false);
      const cfm1 = String(prev1.body.confirmation_id);
      assert.ok(cfm1.startsWith('CFM-'));

      // 4. Cross-user confirmation_id blocked
      const cross = parseMcpText(
        await m2.client.callTool({ name: 'place_order', arguments: { confirmation_id: cfm1 } })
      );
      assert.equal(cross.isError, true);
      assert.equal(cross.body.code, 'CONFIRMATION_USER_MISMATCH');

      // 5. Mutating cart after preview invalidates confirmation_id
      await m1.client.callTool({
        name: 'update_cart_item',
        arguments: { dish_id: 'D0001', quantity: 10 },
      });
      const mutated = parseMcpText(
        await m1.client.callTool({ name: 'place_order', arguments: { confirmation_id: cfm1 } })
      );
      assert.equal(mutated.isError, true);
      assert.equal(mutated.body.code, 'CART_MODIFIED');

      // 6. High-value >₹2,000 order (10 × ₹343 = ₹3,430 + GST) requires confirm_high_value=true
      const prevHv = parseMcpText(await m1.client.callTool({ name: 'preview_order', arguments: {} }));
      assert.equal(prevHv.body.requires_high_value_confirm, true);
      const cfmHv = String(prevHv.body.confirmation_id);

      const blockedHv = parseMcpText(
        await m1.client.callTool({ name: 'place_order', arguments: { confirmation_id: cfmHv } })
      );
      assert.equal(blockedHv.isError, true);
      assert.equal(blockedHv.body.code, 'HIGH_VALUE_CONFIRMATION_REQUIRED');

      const placed = parseMcpText(
        await m1.client.callTool({
          name: 'place_order',
          arguments: { confirmation_id: cfmHv, confirm_high_value: true },
        })
      );
      assert.equal(placed.isError, false);
      assert.equal(placed.body.status, 'PLACED');
      const orderId = String(placed.body.id);

      // 7. Reusing confirmation_id rejected
      const reuse = parseMcpText(
        await m1.client.callTool({
          name: 'place_order',
          arguments: { confirmation_id: cfmHv, confirm_high_value: true },
        })
      );
      assert.equal(reuse.isError, true);
      assert.equal(reuse.body.code, 'CONFIRMATION_ALREADY_USED');

      // 8. Cross-user order tracking isolation
      const crossTrack = parseMcpText(
        await m2.client.callTool({ name: 'track_order', arguments: { order_id: orderId } })
      );
      assert.equal(crossTrack.isError, true);
      assert.equal(crossTrack.body.code, 'ORDER_NOT_FOUND');

      // 9. Expired confirmation_id rejected
      await m1.client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
      const prevExp = parseMcpText(await m1.client.callTool({ name: 'preview_order', arguments: {} }));
      const cfmExp = String(prevExp.body.confirmation_id);
      const db = getDb();
      db.prepare('UPDATE order_confirmations SET expires_at = ? WHERE confirmation_id = ?').run(
        new Date(Date.now() - 60_000).toISOString(),
        cfmExp
      );
      const expired = parseMcpText(
        await m1.client.callTool({ name: 'place_order', arguments: { confirmation_id: cfmExp } })
      );
      assert.equal(expired.isError, true);
      assert.equal(expired.body.code, 'CONFIRMATION_EXPIRED');

      // 10. Cancel works while PLACED
      const prevCancel = parseMcpText(await m1.client.callTool({ name: 'preview_order', arguments: {} }));
      const placedToCancel = parseMcpText(
        await m1.client.callTool({
          name: 'place_order',
          arguments: { confirmation_id: String(prevCancel.body.confirmation_id) },
        })
      );
      const cancelledOk = parseMcpText(
        await m1.client.callTool({
          name: 'cancel_order',
          arguments: { order_id: String(placedToCancel.body.id) },
        })
      );
      assert.equal(cancelledOk.isError, false);
      assert.equal(cancelledOk.body.status, 'CANCELLED');

      // 11. Lifecycle progression + cancel blocked during PREPARING
      orderSimulator.advance(orderId); // ACCEPTED
      const tracked1 = parseMcpText(
        await m1.client.callTool({ name: 'track_order', arguments: { order_id: orderId } })
      );
      assert.equal(tracked1.body.status, 'ACCEPTED');

      orderSimulator.advance(orderId); // PREPARING
      const cantCancel = parseMcpText(
        await m1.client.callTool({ name: 'cancel_order', arguments: { order_id: orderId } })
      );
      assert.equal(cantCancel.isError, true);
      assert.equal(cantCancel.body.code, 'CANNOT_CANCEL');

      orderSimulator.advance(orderId); // OUT_FOR_DELIVERY
      orderSimulator.advance(orderId); // DELIVERED
      const delivered = parseMcpText(
        await m1.client.callTool({ name: 'track_order', arguments: { order_id: orderId } })
      );
      assert.equal(delivered.body.status, 'DELIVERED');
    } finally {
      await m1.close();
      await m2.close();
    }
  });

  it('enforces veg diet blocks on egg/nonveg and REST search filters', async () => {
    const db = getDb();
    const eggDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'egg' LIMIT 1`
      )
      .get() as { id: string };
    const nonvegDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'nonveg' LIMIT 1`
      )
      .get() as { id: string };

    const veg = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const m = await createMcpClient(veg.data.token);
    try {
      const rEgg = parseMcpText(
        await m.client.callTool({ name: 'add_to_cart', arguments: { dish_id: eggDish.id } })
      );
      assert.equal(rEgg.isError, true);
      assert.equal(rEgg.body.code, 'DIET_BLOCKED');

      const rNv = parseMcpText(
        await m.client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonvegDish.id } })
      );
      assert.equal(rNv.isError, true);
      assert.equal(rNv.body.code, 'DIET_BLOCKED');

      const search = await jsonGet(
        '/api/restaurants?city=Bengaluru&veg_only=true&max_price=300&max_eta_minutes=35&min_rating=3.5&open_only=true',
        veg.data.token
      );
      assert.equal(search.status, 200);
      assert.ok(search.data.restaurants.length > 0);
      for (const r of search.data.restaurants) {
        assert.equal(r.is_open, true);
        assert.ok(r.rating >= 3.5);
        for (const d of r.sample_dishes) {
          assert.equal(d.veg_type, 'veg');
          assert.ok(d.price <= 300);
          assert.ok(d.eta_minutes <= 35);
          assert.ok(!d.allergens.includes('peanut'));
        }
      }
    } finally {
      await m.close();
    }
  });
});
