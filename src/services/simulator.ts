import { EventEmitter } from 'node:events';
import { config } from '../config.js';
import { getDb } from '../db.js';
import {
  ORDER_STATUS_SEQUENCE,
  type OrderStatus,
} from '../utils/guardrails.js';

export interface OrderUpdateEvent {
  order_id: string;
  user_id: string;
  status: OrderStatus;
  eta_minutes: number;
  updated_at: string;
  message: string;
  status_history: Array<{ status: string; at: string }>;
}

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PLACED: 'Order placed with the restaurant. Waiting for confirmation.',
  ACCEPTED: 'Restaurant accepted your order!',
  PREPARING: 'Chef is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner has picked up your order and is on the way!',
  DELIVERED: 'Order delivered! Enjoy your meal.',
  CANCELLED: 'Order cancelled.',
};

class OrderSimulator extends EventEmitter {
  private timers = new Map<string, NodeJS.Timeout>();

  start(orderId: string, stepMs: number = config.orderSimStepMs) {
    this.stop(orderId);
    if (stepMs <= 0) return;

    const tick = () => {
      const result = this.advance(orderId);
      if (
        result &&
        result.status !== 'DELIVERED' &&
        result.status !== 'CANCELLED'
      ) {
        const t = setTimeout(tick, stepMs);
        t.unref?.();
        this.timers.set(orderId, t);
      } else {
        this.timers.delete(orderId);
      }
    };

    const timer = setTimeout(tick, stepMs);
    timer.unref?.();
    this.timers.set(orderId, timer);
  }

  stop(orderId: string) {
    const existing = this.timers.get(orderId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(orderId);
    }
  }

  stopAll() {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  advance(orderId: string): OrderUpdateEvent | null {
    const db = getDb();
    const row = db
      .prepare(
        'SELECT id, user_id, status, eta_minutes, status_history_json FROM orders WHERE id = ?'
      )
      .get(orderId) as
      | {
          id: string;
          user_id: string;
          status: OrderStatus;
          eta_minutes: number;
          status_history_json: string;
        }
      | undefined;

    if (!row) return null;
    if (row.status === 'DELIVERED' || row.status === 'CANCELLED') {
      return null;
    }

    const idx = ORDER_STATUS_SEQUENCE.indexOf(
      row.status as (typeof ORDER_STATUS_SEQUENCE)[number]
    );
    if (idx === -1 || idx >= ORDER_STATUS_SEQUENCE.length - 1) {
      return null;
    }

    const nextStatus = ORDER_STATUS_SEQUENCE[idx + 1];
    const now = new Date().toISOString();
    const history: Array<{ status: string; at: string }> = JSON.parse(
      row.status_history_json || '[]'
    );
    history.push({ status: nextStatus, at: now });

    const remainingEta =
      nextStatus === 'DELIVERED'
        ? 0
        : Math.max(
            3,
            Math.round(
              row.eta_minutes *
                (1 - (idx + 1) / ORDER_STATUS_SEQUENCE.length)
            )
          );

    db.prepare(
      'UPDATE orders SET status = ?, eta_minutes = ?, status_history_json = ?, updated_at = ? WHERE id = ?'
    ).run(nextStatus, remainingEta, JSON.stringify(history), now, orderId);

    const event: OrderUpdateEvent = {
      order_id: orderId,
      user_id: row.user_id,
      status: nextStatus,
      eta_minutes: remainingEta,
      updated_at: now,
      message: STATUS_MESSAGES[nextStatus],
      status_history: history,
    };

    this.emit('update', event);
    this.emit(`order:${orderId}`, event);
    this.emit(`user:${row.user_id}`, event);
    return event;
  }

  emitCustom(event: OrderUpdateEvent) {
    this.emit('update', event);
    this.emit(`order:${event.order_id}`, event);
    this.emit(`user:${event.user_id}`, event);
  }

  getStatusMessage(status: OrderStatus): string {
    return STATUS_MESSAGES[status] || status;
  }
}

export const orderSimulator = new OrderSimulator();
orderSimulator.setMaxListeners(100);
