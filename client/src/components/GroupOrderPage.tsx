import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, Users } from 'lucide-react';
import type { Cart, RestaurantItem } from '../types';

export function GroupOrderPage({ code }: { code: string }) {
  const [data, setData] = useState<{
    code: string;
    title: string;
    city: string;
    host_name: string;
    host_diet: string;
    host_allergens: string[];
    cart: Cart;
    restaurants: RestaurantItem[];
  } | null>(null);
  const [friendName, setFriendName] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const res = await fetch(`/api/groups/${code}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Group order not found');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load group order');
    }
  };

  useEffect(() => {
    load();
  }, [code]);

  const addItem = async (dishId: string, dishName: string) => {
    if (!friendName.trim()) {
      setMsg('Enter your name first so everyone knows what you added!');
      return;
    }
    const res = await fetch(`/api/groups/${code}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dish_id: dishId,
        quantity: 1,
        friend_name: friendName.trim(),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(`Blocked: ${json.error || 'Unable to add item'}`);
      return;
    }
    setMsg(`Added ${dishName} for ${friendName.trim()}!`);
    setData((prev) => (prev ? { ...prev, cart: json.cart } : prev));
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 p-6">
        <div className="rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="font-bold text-red-700">{error}</p>
          <a href="/" className="mt-3 inline-block text-sm text-orange-600 underline">
            Go to Twiggy Genie
          </a>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-sm text-stone-500">
        Loading shared group order…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 p-4 sm:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="rounded-2xl border border-orange-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-500 text-white">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-stone-900">{data.title}</h1>
                <p className="text-xs text-stone-500">
                  Hosted by <strong>{data.host_name}</strong> · {data.city} · Code{' '}
                  <span className="font-mono font-semibold text-orange-600">{data.code}</span>
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Host safety: {data.host_diet}
              {data.host_allergens.length > 0
                ? `, no ${data.host_allergens.join('/')}`
                : ''}
            </span>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              placeholder="Your name (e.g., Priya)"
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              className="flex-1 rounded-xl border border-stone-200 px-3.5 py-2 text-sm focus:border-orange-400 focus:outline-none"
            />
            <div className="rounded-xl bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800">
              Shared Cart: {data.cart.item_count} item(s) · ₹{data.cart.estimated_total}
            </div>
          </div>
          {msg && (
            <p className="mt-2 rounded-lg bg-stone-100 px-3 py-1.5 text-xs text-stone-700">
              {msg}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.restaurants.slice(0, 6).map((r) => (
            <div key={r.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <h2 className="font-bold text-stone-900">{r.name}</h2>
              <p className="text-xs text-stone-500">
                {r.cuisine} · ⭐ {r.rating} · ETA {r.eta_minutes}m
              </p>
              <div className="mt-3 space-y-2">
                {(r.sample_dishes || []).slice(0, 3).map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2"
                  >
                    <div>
                      <p className="text-xs font-semibold text-stone-900">{d.name}</p>
                      <p className="text-[11px] text-stone-500">₹{d.price}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addItem(d.id, d.name)}
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-orange-600"
                    >
                      <Plus className="h-3 w-3" /> Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
