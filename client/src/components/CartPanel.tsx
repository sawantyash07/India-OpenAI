import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import type { Cart, OrderPreview } from '../types';

interface CartPanelProps {
  cart: Cart | null;
  preview: OrderPreview | null;
  loading: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onPreview: () => void;
  onPlaceOrder: (confirmationId: string, confirmHighValue: boolean) => void;
  onCancelPreview: () => void;
  onCreateGroupOrder: () => void;
}

function VegBadge({ type, jain }: { type: string; jain: boolean }) {
  const color =
    type === 'veg'
      ? 'border-emerald-600 text-emerald-600'
      : type === 'egg'
        ? 'border-amber-600 text-amber-600'
        : 'border-red-600 text-red-600';
  const dot =
    type === 'veg'
      ? 'bg-emerald-600'
      : type === 'egg'
        ? 'bg-amber-600'
        : 'bg-red-600';
  return (
    <span className="inline-flex items-center gap-1">
      <span
        className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${color}`}
        title={type}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      </span>
      {jain && (
        <span className="rounded bg-lime-100 px-1 py-0.2 text-[9.5px] font-semibold text-lime-800">
          JAIN
        </span>
      )}
    </span>
  );
}

export function CartPanel({
  cart,
  preview,
  loading,
  onUpdateQty,
  onClearCart,
  onPreview,
  onPlaceOrder,
  onCancelPreview,
  onCreateGroupOrder,
}: CartPanelProps) {
  const [highValueAck, setHighValueAck] = useState(false);

  React.useEffect(() => {
    setHighValueAck(false);
  }, [preview?.confirmation_id]);

  const items = cart?.items || [];

  return (
    <aside className="flex h-full flex-col border-l border-stone-200 bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-stone-900">Your Cart</h2>
            <p className="text-[11px] text-stone-500">
              {cart?.item_count || 0} item{cart?.item_count === 1 ? '' : 's'}
              {cart && cart.eta_minutes > 0 ? ` · ETA ${cart.eta_minutes} min` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCreateGroupOrder}
            title="Start a shared group order link"
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-orange-50 hover:border-orange-200 hover:text-orange-700 transition"
          >
            <Users className="h-3.5 w-3.5" />
            Group
          </button>
          {items.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              title="Clear cart"
              className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Items */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-stone-700">Your cart is empty</p>
            <p className="mt-1 max-w-[220px] text-xs text-stone-400">
              Ask Genie to find dishes or browse the menu to add items safely.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-stone-200/80 bg-stone-50/50 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <VegBadge type={item.veg_type} jain={item.jain_friendly} />
                      <span className="truncate text-sm font-semibold text-stone-900">
                        {item.dish_name}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {item.restaurant_name} · <span className="font-mono">{item.dish_id}</span>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-stone-500">
                      {item.spice_level > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-orange-600">
                          <Flame className="h-3 w-3" /> {item.spice_level}/5
                        </span>
                      )}
                      {item.added_by && item.added_by !== 'You' && (
                        <span className="rounded bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">
                          by {item.added_by}
                        </span>
                      )}
                      {item.allergens.length > 0 && (
                        <span className="text-stone-400">
                          {item.allergens.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-stone-900">₹{item.line_total}</p>
                    <p className="text-[10.5px] text-stone-400">₹{item.unit_price} ea</p>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[10.5px] text-emerald-700">
                    <ShieldCheck className="h-3 w-3" />
                    Safe for profile
                  </span>
                  <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                      className="flex h-6 w-6 items-center justify-center rounded text-stone-600 hover:bg-stone-100"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[20px] text-center text-xs font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                      className="flex h-6 w-6 items-center justify-center rounded text-stone-600 hover:bg-stone-100"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer / Bill / Preview Confirm */}
      {cart && items.length > 0 && (
        <div className="border-t border-stone-200 bg-stone-50/70 p-4 space-y-3">
          {cart.requires_high_value_confirm && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <strong>High-value guardrail:</strong> Total exceeds ₹2,000. Explicit double confirmation required.
              </span>
            </div>
          )}

          {cart.safety_issues.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {cart.safety_issues.join(' ')}
            </div>
          )}

          <div className="space-y-1 text-xs text-stone-600">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-medium text-stone-900">₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery fee</span>
              <span className="font-medium text-stone-900">
                {cart.delivery_fee === 0 ? (
                  <span className="text-emerald-600">FREE</span>
                ) : (
                  `₹${cart.delivery_fee}`
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span>GST (5%)</span>
              <span className="font-medium text-stone-900">₹{cart.taxes}</span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-bold text-stone-900">
              <span>Total</span>
              <span>₹{cart.estimated_total}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-stone-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-orange-500" />
            <span className="truncate">{cart.delivery_address}</span>
          </div>

          {!preview ? (
            <button
              type="button"
              disabled={loading || cart.safety_issues.length > 0}
              onClick={onPreview}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600 transition disabled:opacity-50"
            >
              <Clock className="h-4 w-4" />
              {loading ? 'Preparing preview…' : 'Preview & Order'}
            </button>
          ) : (
            <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-white p-3 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Ready to confirm
                </span>
                <button
                  type="button"
                  onClick={onCancelPreview}
                  className="text-[11px] text-stone-400 hover:text-stone-700"
                >
                  Cancel
                </button>
              </div>
              <p className="font-mono text-[11px] text-stone-600">
                ID: <strong className="text-stone-900">{preview.confirmation_id}</strong> · ETA {preview.eta_minutes}m
              </p>

              {preview.requires_high_value_confirm && (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900 border border-amber-200">
                  <input
                    type="checkbox"
                    checked={highValueAck}
                    onChange={(e) => setHighValueAck(e.target.checked)}
                    className="mt-0.5 accent-amber-600"
                  />
                  <span>
                    I confirm placing this high-value order of <strong>₹{preview.total}</strong>.
                  </span>
                </label>
              )}

              <button
                type="button"
                disabled={
                  loading ||
                  (preview.requires_high_value_confirm && !highValueAck)
                }
                onClick={() =>
                  onPlaceOrder(preview.confirmation_id, highValueAck)
                }
                className="w-full rounded-xl bg-emerald-600 py-2 text-sm font-semibold text-white hover:bg-emerald-700 transition disabled:opacity-50"
              >
                {loading ? 'Placing order…' : `Confirm & Pay ₹${preview.total}`}
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
