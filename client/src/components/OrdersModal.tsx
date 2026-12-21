import React from 'react';
import { FastForward, Package, X, XCircle } from 'lucide-react';
import type { Order } from '../types';

export function OrdersModal({
  orders,
  onClose,
  onAdvance,
  onCancel,
}: {
  orders: Order[];
  onClose: () => void;
  onAdvance: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">Your Orders</h2>
            <p className="text-xs text-stone-500">
              Live order lifecycle pushed via SSE (`PLACED → DELIVERED`)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="py-12 text-center text-sm text-stone-400">
            <Package className="mx-auto mb-2 h-8 w-8 text-stone-300" />
            No orders yet.
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => {
              const cancellable = o.status === 'PLACED' || o.status === 'ACCEPTED';
              const active = o.status !== 'DELIVERED' && o.status !== 'CANCELLED';
              return (
                <div
                  key={o.id}
                  className="rounded-xl border border-stone-200 bg-stone-50/50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-stone-900">
                          {o.id}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                            o.status === 'CANCELLED'
                              ? 'bg-red-100 text-red-700'
                              : o.status === 'DELIVERED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-orange-100 text-orange-700'
                          }`}
                        >
                          {o.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {o.restaurant_names.join(', ')} · {o.items.length} item(s) · ₹{o.total}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {active && (
                        <button
                          type="button"
                          onClick={() => onAdvance(o.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-white px-2.5 py-1 text-xs font-medium text-orange-700 hover:bg-orange-50"
                        >
                          <FastForward className="h-3.5 w-3.5" />
                          Advance
                        </button>
                      )}
                      {cancellable && (
                        <button
                          type="button"
                          onClick={() => onCancel(o.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 text-xs text-stone-600">
                    {o.items
                      .map((i) => `${i.quantity}× ${i.dish_name} (₹${i.line_total})`)
                      .join(', ')}
                  </div>
                  <p className="mt-1 text-[11px] text-stone-400">{o.status_message}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
