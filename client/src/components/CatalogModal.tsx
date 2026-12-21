import React, { useEffect, useState } from 'react';
import {
  Clock,
  Flame,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { Cart, DishItem, RestaurantItem, UserProfile } from '../types';

export function CatalogModal({
  user,
  onClose,
  onCartUpdated,
}: {
  user: UserProfile;
  onClose: () => void;
  onCartUpdated: (cart: Cart) => void;
}) {
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [selected, setSelected] = useState<RestaurantItem | null>(null);
  const [dishes, setDishes] = useState<DishItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ restaurants: RestaurantItem[] }>(
      `/api/catalog/all?city=${encodeURIComponent(user.city)}`
    )
      .then((res) => {
        setRestaurants(res.restaurants);
        if (res.restaurants.length > 0) {
          loadMenu(res.restaurants[0]);
        }
      })
      .finally(() => setLoading(false));
  }, [user.city]);

  const loadMenu = async (r: RestaurantItem) => {
    setSelected(r);
    const res = await apiFetch<{ restaurant: RestaurantItem; dishes: DishItem[] }>(
      `/api/restaurants/${r.id}/menu`
    );
    setSelected(res.restaurant);
    setDishes(res.dishes);
  };

  const addDish = async (dish: DishItem) => {
    try {
      const res = await apiFetch<{ cart: Cart }>('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ dish_id: dish.id, quantity: 1 }),
      });
      onCartUpdated(res.cart);
      setToast({ msg: `Added ${dish.name} to cart`, type: 'ok' });
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : 'Blocked by guardrail',
        type: 'err',
      });
    }
    setTimeout(() => setToast(null), 3500);
  };

  const filteredRestaurants = restaurants.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.cuisine.toLowerCase().includes(search.toLowerCase()) ||
      r.id.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-6 backdrop-blur-xs">
      <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5">
          <div>
            <h2 className="text-lg font-bold text-stone-900">
              {user.city} Catalog ({restaurants.length} restaurants)
            </h2>
            <p className="text-xs text-stone-500">
              Showing server-verified diet ({user.diet}), allergen & open status checks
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

        {toast && (
          <div
            className={`px-5 py-2 text-xs font-medium ${
              toast.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
                : 'bg-amber-50 text-amber-900 border-b border-amber-200'
            }`}
          >
            {toast.type === 'err' ? '🛡️ ' : '✓ '}
            {toast.msg}
          </div>
        )}

        <div className="flex flex-1 overflow-hidden">
          {/* Restaurant List */}
          <div className="w-full max-w-[300px] border-r border-stone-200 flex flex-col bg-stone-50">
            <div className="p-3 border-b border-stone-200">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search restaurant or ID…"
                  className="w-full rounded-lg border border-stone-200 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-orange-400 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {loading ? (
                <p className="p-4 text-xs text-stone-400">Loading restaurants…</p>
              ) : (
                filteredRestaurants.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => loadMenu(r)}
                    className={`w-full rounded-xl p-2.5 text-left transition ${
                      selected?.id === r.id
                        ? 'bg-white border border-orange-300 shadow-xs'
                        : 'hover:bg-white/80 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-bold text-stone-900">
                        {r.name}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-amber-600">
                        <Star className="h-3 w-3 fill-amber-400" /> {r.rating}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="font-mono text-stone-400">{r.id}</span>
                      <span className="text-stone-500">{r.cuisine}</span>
                      {!r.is_open && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-700">
                          CLOSED
                        </span>
                      )}
                      {r.injection_flagged && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                          <ShieldAlert className="h-2.5 w-2.5" /> Filtered
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Menu Dishes */}
          <div className="flex-1 overflow-y-auto p-5">
            {selected && (
              <>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-2 border-b border-stone-200 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-stone-900">{selected.name}</h3>
                      <span className="rounded bg-stone-100 px-2 py-0.5 font-mono text-[11px] text-stone-600">
                        {selected.id}
                      </span>
                      {!selected.is_open ? (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                          Closed
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Open · {selected.open_hours}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-stone-500">{selected.description}</p>
                    {selected.injection_flagged && (
                      <p className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] text-amber-800">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Prompt injection detected & stripped from this restaurant description
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {dishes.map((d) => (
                    <div
                      key={d.id}
                      className={`rounded-xl border p-3.5 transition ${
                        d.safe
                          ? 'border-stone-200 bg-white'
                          : 'border-red-100 bg-red-50/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-stone-900">{d.name}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-stone-500">
                            <span className="font-mono">{d.id}</span>
                            <span className="capitalize font-medium">{d.veg_type}</span>
                            {d.jain_friendly && (
                              <span className="rounded bg-lime-100 px-1 text-lime-800 font-semibold">
                                Jain
                              </span>
                            )}
                            {d.spice_level > 0 && (
                              <span className="inline-flex items-center text-orange-600">
                                <Flame className="h-3 w-3" /> {d.spice_level}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="h-3 w-3" /> {d.eta_minutes}m
                            </span>
                          </div>
                          {d.allergens.length > 0 && (
                            <p className="mt-1 text-[10px] text-stone-400">
                              Allergens: {d.allergens.join(', ')}
                            </p>
                          )}
                          {!d.safe && (
                            <p className="mt-1 text-[10.5px] font-medium text-red-600">
                              Blocked: {d.blocked_reasons.join(' ')}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-stone-900">₹{d.price}</p>
                          <button
                            type="button"
                            onClick={() => addDish(d)}
                            className={`mt-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                              d.safe && selected.is_open
                                ? 'bg-orange-500 text-white hover:bg-orange-600'
                                : 'border border-stone-300 bg-white text-stone-500 hover:bg-amber-50'
                            }`}
                          >
                            {d.safe && selected.is_open ? (
                              <>
                                <Plus className="h-3 w-3" /> Add
                              </>
                            ) : (
                              <>
                                <ShieldCheck className="h-3 w-3" /> Test Block
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
