import React, { useCallback, useEffect, useState } from 'react';
import {
  LogOut,
  MapPin,
  Package,
  Plug,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  User,
  X,
} from 'lucide-react';
import { apiFetch, getStoredToken, setStoredToken, streamChat } from './api';
import type {
  Cart,
  ChatMessage,
  GuardrailEvent,
  Order,
  OrderPreview,
  TimeContext,
  ToolCallTrace,
  UserProfile,
  UsualSummary,
} from './types';
import { AuthModal } from './components/AuthModal';
import { ChatPanel } from './components/ChatPanel';
import { CartPanel } from './components/CartPanel';
import { ProfileModal } from './components/ProfileModal';
import { CatalogModal } from './components/CatalogModal';
import { OrdersModal } from './components/OrdersModal';
import { McpInfoModal } from './components/McpInfoModal';
import { GroupOrderPage } from './components/GroupOrderPage';

export function App() {
  // Handle standalone shared group order link: /group/:code
  const groupMatch = window.location.pathname.match(/^\/group\/([A-Za-z0-9]+)/);
  if (groupMatch) {
    return <GroupOrderPage code={groupMatch[1]} />;
  }

  return <GenieWorkspace />;
}

function GenieWorkspace() {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [usual, setUsual] = useState<UsualSummary | null>(null);
  const [timeContext, setTimeContext] = useState<TimeContext | null>(null);
  const [guardrailEvents, setGuardrailEvents] = useState<GuardrailEvent[]>([]);

  const [streaming, setStreaming] = useState(false);
  const [cartLoading, setCartLoading] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const [modal, setModal] = useState<'profile' | 'catalog' | 'orders' | 'mcp' | null>(null);

  const showBanner = (msg: string) => {
    setBanner(msg);
    setTimeout(() => setBanner(null), 5000);
  };

  const loadWorkspace = useCallback(async () => {
    try {
      const [profRes, cartRes, chatRes, ordRes] = await Promise.all([
        apiFetch<{
          user: UserProfile;
          usual: UsualSummary | null;
          time_context: TimeContext;
          guardrail_events: GuardrailEvent[];
        }>('/api/profile'),
        apiFetch<Cart>('/api/cart'),
        apiFetch<{ messages: ChatMessage[] }>('/api/chat/history'),
        apiFetch<{ orders: Order[]; usual: UsualSummary | null }>('/api/orders'),
      ]);
      setUser(profRes.user);
      setUsual(profRes.usual);
      setTimeContext(profRes.time_context);
      setGuardrailEvents(profRes.guardrail_events);
      setCart(cartRes);
      setMessages(chatRes.messages);
      setOrders(ordRes.orders);
    } catch {
      setStoredToken(null);
      setToken(null);
      setUser(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    if (!token) {
      setBooting(false);
      return;
    }
    loadWorkspace();
  }, [token, loadWorkspace]);

  // G3: Live order tracking pushed over SSE
  useEffect(() => {
    if (!token || !user) return;
    const es = new EventSource(`/api/orders/stream/live?token=${encodeURIComponent(token)}`);
    es.addEventListener('order_update', (event) => {
      try {
        const update = JSON.parse((event as MessageEvent).data) as {
          order_id: string;
          status: Order['status'];
          eta_minutes: number;
          updated_at: string;
          message: string;
          status_history: Array<{ status: string; at: string }>;
        };
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === update.order_id);
          if (!exists) {
            apiFetch<Order>(`/api/orders/${update.order_id}`)
              .then((full) =>
                setOrders((cur) =>
                  cur.some((x) => x.id === full.id) ? cur : [full, ...cur]
                )
              )
              .catch(() => {});
            return prev;
          }
          return prev.map((o) =>
            o.id === update.order_id
              ? {
                  ...o,
                  status: update.status,
                  eta_minutes: update.eta_minutes,
                  updated_at: update.updated_at,
                  status_message: update.message,
                  status_history: update.status_history,
                }
              : o
          );
        });
      } catch {
        // ignore parse error
      }
    });
    return () => es.close();
  }, [token, user?.id]);

  const handleAuth = (u: UserProfile, t: string) => {
    setUser(u);
    setToken(t);
    setBooting(true);
  };

  const handleLogout = () => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setMessages([]);
    setCart(null);
    setOrders([]);
    setPreview(null);
  };

  const handleSendChat = async (text: string) => {
    if (!user || streaming) return;
    const userMsg: ChatMessage = {
      id: `local_u_${Date.now()}`,
      role: 'user',
      content: text,
      tool_calls: [],
      created_at: new Date().toISOString(),
    };
    const assistantId = `local_a_${Date.now()}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tool_calls: [],
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setStreaming(true);

    try {
      await streamChat(text, (event, data) => {
        if (event === 'tool_start') {
          const d = data as { id: string; tool: string; args: Record<string, unknown> };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    tool_calls: [
                      ...m.tool_calls,
                      { id: d.id, tool: d.tool, args: d.args, status: 'running' },
                    ],
                  }
                : m
            )
          );
        } else if (event === 'tool_end') {
          const trace = data as ToolCallTrace;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    tool_calls: m.tool_calls.map((tc) =>
                      tc.id === trace.id ? { ...trace, status: 'done' } : tc
                    ),
                  }
                : m
            )
          );
        } else if (event === 'token') {
          const d = data as { text: string };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + d.text } : m
            )
          );
        } else if (event === 'cart') {
          setCart(data as Cart);
          setPreview(null);
        } else if (event === 'order') {
          const ord = data as Order;
          setOrders((prev) => [ord, ...prev.filter((x) => x.id !== ord.id)]);
          setPreview(null);
        } else if (event === 'done') {
          const done = data as {
            reply: string;
            cart: Cart;
            provider: string;
            model: string;
            cost_usd: number;
            latency_ms: number;
          };
          setCart(done.cart);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: done.reply,
                    metadata: {
                      provider: done.provider,
                      model: done.model,
                      cost_usd: done.cost_usd,
                      latency_ms: done.latency_ms,
                    },
                  }
                : m
            )
          );
          // Refresh guardrail audit events quietly
          apiFetch<{ guardrail_events: GuardrailEvent[] }>('/api/profile')
            .then((r) => setGuardrailEvents(r.guardrail_events))
            .catch(() => {});
        } else if (event === 'error') {
          const d = data as { message: string };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: `⚠️ ${d.message || 'Something went wrong.'}` }
                : m
            )
          );
        }
      });
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: `⚠️ ${err instanceof Error ? err.message : 'Connection error.'}`,
              }
            : m
        )
      );
    } finally {
      setStreaming(false);
    }
  };

  const handleClearChat = async () => {
    await apiFetch('/api/chat/history', { method: 'DELETE' });
    setMessages([]);
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    setCartLoading(true);
    try {
      const res = await apiFetch<{ cart: Cart }>(`/api/cart/items/${dishId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity: qty }),
      });
      setCart(res.cart);
      setPreview(null);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Failed to update cart');
    } finally {
      setCartLoading(false);
    }
  };

  const handleClearCart = async () => {
    setCartLoading(true);
    try {
      const res = await apiFetch<{ cart: Cart }>('/api/cart', { method: 'DELETE' });
      setCart(res.cart);
      setPreview(null);
    } finally {
      setCartLoading(false);
    }
  };

  const handlePreview = async () => {
    setCartLoading(true);
    try {
      const res = await apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' });
      setPreview(res);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setCartLoading(false);
    }
  };

  const handlePlaceOrder = async (confirmationId: string, confirmHighValue: boolean) => {
    setCartLoading(true);
    try {
      const order = await apiFetch<Order>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          confirmation_id: confirmationId,
          confirm_high_value: confirmHighValue,
        }),
      });
      setOrders((prev) => [order, ...prev]);
      setPreview(null);
      const latestCart = await apiFetch<Cart>('/api/cart');
      setCart(latestCart);
      setMobileCartOpen(false);
      showBanner(`Order ${order.id} placed! Tracking live updates above.`);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Order failed');
    } finally {
      setCartLoading(false);
    }
  };

  const handleAdvanceOrder = async (orderId: string) => {
    try {
      const updated = await apiFetch<Order>(`/api/orders/${orderId}/advance`, {
        method: 'POST',
      });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Could not advance order');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const updated = await apiFetch<Order>(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled from Genie UI' }),
      });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      showBanner(`Order ${orderId} cancelled.`);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Cannot cancel order');
    }
  };

  const handleCreateGroupOrder = async () => {
    try {
      const res = await apiFetch<{ code: string; share_url: string }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ title: `${user?.name.split(' ')[0]}'s Group Order` }),
      });
      await navigator.clipboard?.writeText(res.share_url).catch(() => {});
      showBanner(`Group order created & link copied: ${res.share_url}`);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Could not create group order');
    }
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-sm text-stone-500">
        Loading Twiggy Genie…
      </div>
    );
  }

  if (!token || !user) {
    return <AuthModal onAuth={handleAuth} />;
  }

  const activeOrder =
    orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED') || null;

  // Serverless fallback: poll active order every 5s so live status advances even on Vercel where timers freeze between requests
  useEffect(() => {
    if (!token || !activeOrder) return;
    const id = activeOrder.id;
    const timer = setInterval(() => {
      apiFetch<Order>(`/api/orders/${id}`)
        .then((updated) => {
          setOrders((prev) =>
            prev.map((o) => (o.id === updated.id ? updated : o))
          );
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [token, activeOrder?.id]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-stone-50">
      {/* Top Navbar */}
      <header className="flex h-15 shrink-0 items-center justify-between gap-2 border-b border-stone-200 bg-white px-3 sm:px-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-sm font-extrabold tracking-tight text-stone-900 leading-none">
                Twiggy Genie
              </h1>
              <p className="mt-0.5 text-[10.5px] font-medium text-stone-400">
                MCP-powered AI ordering
              </p>
            </div>
          </div>

          {/* Profile Safety Chips */}
          <button
            type="button"
            onClick={() => setModal('profile')}
            className="hidden md:flex items-center gap-2 rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs hover:border-orange-300 hover:bg-orange-50/60 transition"
          >
            <MapPin className="h-3.5 w-3.5 text-orange-500" />
            <span className="font-semibold text-stone-800">{user.city}</span>
            <span className="text-stone-300">|</span>
            <span className="inline-flex items-center gap-1 capitalize font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              {user.diet}
            </span>
            {user.allergens.length > 0 && (
              <>
                <span className="text-stone-300">|</span>
                <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10.5px] font-semibold text-red-700">
                  no {user.allergens.join(', ')}
                </span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setModal('catalog')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 transition"
          >
            <Store className="h-3.5 w-3.5 text-stone-500" />
            <span className="hidden sm:inline">Menu</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('orders')}
            className="relative inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 transition"
          >
            <Package className="h-3.5 w-3.5 text-stone-500" />
            <span className="hidden sm:inline">Orders</span>
            {activeOrder && (
              <span className="h-2 w-2 rounded-full bg-orange-500 animate-pulse" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setModal('mcp')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 transition"
          >
            <Plug className="h-3.5 w-3.5 text-orange-400" />
            <span className="hidden sm:inline">MCP</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('profile')}
            className="inline-flex md:hidden items-center justify-center rounded-lg border border-stone-200 p-1.5 text-stone-600"
            title="Profile"
          >
            <User className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="relative inline-flex lg:hidden items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1.5 text-xs font-semibold text-white"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>{cart?.item_count || 0}</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 transition"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {banner && (
        <div className="flex items-center justify-between bg-emerald-600 px-4 py-2 text-xs font-medium text-white">
          <span className="truncate">{banner}</span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Split View */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 min-w-0">
          <ChatPanel
            user={user}
            messages={messages}
            activeOrder={activeOrder}
            usual={usual}
            timeContext={timeContext}
            streaming={streaming}
            onSend={handleSendChat}
            onClearChat={handleClearChat}
            onAdvanceOrder={handleAdvanceOrder}
            onCancelOrder={handleCancelOrder}
          />
        </div>

        {/* Desktop Cart Sidebar */}
        <div className="hidden lg:block w-[370px] shrink-0">
          <CartPanel
            cart={cart}
            preview={preview}
            loading={cartLoading}
            onUpdateQty={handleUpdateQty}
            onClearCart={handleClearCart}
            onPreview={handlePreview}
            onPlaceOrder={handlePlaceOrder}
            onCancelPreview={() => setPreview(null)}
            onCreateGroupOrder={handleCreateGroupOrder}
          />
        </div>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40 lg:hidden">
          <div className="relative h-full w-full max-w-sm bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              className="absolute right-3 top-3 z-10 rounded-lg bg-stone-100 p-1.5 text-stone-600"
            >
              <X className="h-4 w-4" />
            </button>
            <CartPanel
              cart={cart}
              preview={preview}
              loading={cartLoading}
              onUpdateQty={handleUpdateQty}
              onClearCart={handleClearCart}
              onPreview={handlePreview}
              onPlaceOrder={handlePlaceOrder}
              onCancelPreview={() => setPreview(null)}
              onCreateGroupOrder={handleCreateGroupOrder}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      {modal === 'profile' && (
        <ProfileModal
          user={user}
          guardrailEvents={guardrailEvents}
          onClose={() => setModal(null)}
          onSaved={(updatedUser, updatedCart) => {
            setUser(updatedUser);
            setCart(updatedCart);
            setPreview(null);
            showBanner('Safety profile updated.');
          }}
        />
      )}
      {modal === 'catalog' && (
        <CatalogModal
          user={user}
          onClose={() => setModal(null)}
          onCartUpdated={(updatedCart) => {
            setCart(updatedCart);
            setPreview(null);
          }}
        />
      )}
      {modal === 'orders' && (
        <OrdersModal
          orders={orders}
          onClose={() => setModal(null)}
          onAdvance={handleAdvanceOrder}
          onCancel={handleCancelOrder}
        />
      )}
      {modal === 'mcp' && (
        <McpInfoModal token={token} onClose={() => setModal(null)} />
      )}
    </div>
  );
}
export default App;
