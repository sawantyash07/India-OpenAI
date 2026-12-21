import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  Clock,
  CheckCircle2,
  RotateCcw,
  FastForward,
  XCircle,
} from 'lucide-react';
import type {
  ChatMessage,
  Order,
  TimeContext,
  ToolCallTrace,
  UserProfile,
  UsualSummary,
} from '../types';

interface ChatPanelProps {
  user: UserProfile;
  messages: ChatMessage[];
  activeOrder: Order | null;
  usual: UsualSummary | null;
  timeContext: TimeContext | null;
  streaming: boolean;
  onSend: (text: string) => void;
  onClearChat: () => void;
  onAdvanceOrder: (orderId: string) => void;
  onCancelOrder: (orderId: string) => void;
}

const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-stone-900">
          {p.slice(2, -2)}
        </strong>
      );
    }
    if (p.startsWith('`') && p.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[12px] text-orange-700"
        >
          {p.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{p}</React.Fragment>;
  });
}

function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[14.5px] leading-relaxed text-stone-800">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-400" />
              <span>{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }
        if (/^\d+\.\s/.test(trimmed)) {
          const m = trimmed.match(/^(\d+\.)\s(.*)$/);
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="shrink-0 font-semibold text-orange-600">{m?.[1]}</span>
              <span>{renderInlineMarkdown(m?.[2] || '')}</span>
            </div>
          );
        }
        if (trimmed.startsWith('### ')) {
          return (
            <p key={i} className="pt-1 font-semibold text-stone-900">
              {renderInlineMarkdown(trimmed.slice(4))}
            </p>
          );
        }
        return <p key={i}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

function ToolCallDrawer({ calls }: { calls: ToolCallTrace[] }) {
  const [open, setOpen] = useState(false);
  const blockedCount = calls.filter((c) => c.guardrail_blocked).length;
  const isRunning = calls.some((c) => c.status === 'running');

  return (
    <div className="mb-2.5 overflow-hidden rounded-xl border border-stone-200/90 bg-stone-50/90 text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-stone-100/70 transition"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Wrench className="h-3.5 w-3.5 text-stone-500" />
          <span className="font-medium text-stone-700">
            {isRunning ? 'Calling MCP tools…' : `${calls.length} MCP tool call${calls.length > 1 ? 's' : ''}`}
          </span>
          <div className="flex flex-wrap gap-1">
            {calls.map((c) => (
              <span
                key={c.id}
                className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                  c.guardrail_blocked
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : c.is_error
                      ? 'bg-red-100 text-red-700'
                      : c.status === 'running'
                        ? 'bg-orange-100 text-orange-700 animate-pulse'
                        : 'bg-white text-stone-600 border border-stone-200'
                }`}
              >
                {c.tool}
              </span>
            ))}
          </div>
          {blockedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800">
              <ShieldAlert className="h-3 w-3" />
              {blockedCount} guardrail blocked
            </span>
          )}
        </div>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-stone-400" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-stone-400" />
        )}
      </button>

      {open && (
        <div className="divide-y divide-stone-200 border-t border-stone-200 bg-white">
          {calls.map((c) => (
            <div key={c.id} className="space-y-1.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-stone-900">
                    {c.tool}
                  </span>
                  {c.guardrail_blocked && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      <ShieldAlert className="h-3 w-3" /> GUARDRAIL
                    </span>
                  )}
                </div>
                {typeof c.latency_ms === 'number' && (
                  <span className="font-mono text-[10.5px] text-stone-400">
                    {c.latency_ms}ms
                  </span>
                )}
              </div>
              <pre className="overflow-x-auto rounded-lg bg-stone-900 p-2 font-mono text-[10.5px] text-stone-100">
                args: {JSON.stringify(c.args)}
              </pre>
              {c.result !== undefined && (
                <pre
                  className={`max-h-40 overflow-auto rounded-lg p-2 font-mono text-[10.5px] ${
                    c.guardrail_blocked
                      ? 'bg-amber-50 text-amber-900 border border-amber-200'
                      : c.is_error
                        ? 'bg-red-50 text-red-900'
                        : 'bg-stone-50 text-stone-700 border border-stone-200'
                  }`}
                >
                  {JSON.stringify(c.result, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LiveOrderCard({
  order,
  onAdvance,
  onCancel,
}: {
  order: Order;
  onAdvance: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const stepIdx = STEPS.indexOf(order.status);
  const isCancelled = order.status === 'CANCELLED';
  const isDone = order.status === 'DELIVERED' || isCancelled;

  return (
    <div className="mx-auto mb-3 max-w-3xl rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50/90 to-amber-50/60 p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500 text-white shadow-sm">
            {order.status === 'DELIVERED' ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <Clock className={`h-5 w-5 ${!isDone ? 'animate-pulse' : ''}`} />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-stone-900">
                Live Order {order.id}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isCancelled
                    ? 'bg-red-100 text-red-700'
                    : order.status === 'DELIVERED'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-orange-100 text-orange-700'
                }`}
              >
                {order.status.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-xs text-stone-600">
              {order.restaurant_names.join(', ')} · ₹{order.total}
              {!isDone && order.eta_minutes > 0 ? ` · ETA ${order.eta_minutes} min` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {!isDone && (
            <button
              type="button"
              onClick={() => onAdvance(order.id)}
              title="Fast-forward status (demo)"
              className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-white px-2.5 py-1 text-xs font-medium text-orange-700 hover:bg-orange-50 transition"
            >
              <FastForward className="h-3.5 w-3.5" />
              Next Step
            </button>
          )}
          {(order.status === 'PLACED' || order.status === 'ACCEPTED') && (
            <button
              type="button"
              onClick={() => onCancel(order.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 transition"
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel
            </button>
          )}
        </div>
      </div>

      {!isCancelled && (
        <div className="mt-3 flex items-center gap-1">
          {STEPS.map((step, idx) => (
            <div key={step} className="flex-1">
              <div
                className={`h-1.5 rounded-full transition-all duration-500 ${
                  idx <= stepIdx ? 'bg-orange-500' : 'bg-stone-200'
                }`}
              />
              <p
                className={`mt-1 text-[9.5px] font-medium ${
                  idx <= stepIdx ? 'text-orange-700' : 'text-stone-400'
                }`}
              >
                {step.replace(/_/g, ' ')}
              </p>
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-xs text-stone-600">{order.status_message}</p>
    </div>
  );
}

export function ChatPanel({
  user,
  messages,
  activeOrder,
  usual,
  timeContext,
  streaming,
  onSend,
  onClearChat,
  onAdvanceOrder,
  onCancelOrder,
}: ChatPanelProps) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const bottomRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streaming, activeOrder?.status]);

  // Speak last assistant reply when TTS is enabled (Bonus voice out)
  const lastAssistantId = useMemo(() => {
    const last = [...messages].reverse().find((m) => m.role === 'assistant');
    return last?.id;
  }, [messages]);

  React.useEffect(() => {
    if (!ttsEnabled || streaming || !lastAssistantId) return;
    const msg = messages.find((m) => m.id === lastAssistantId);
    if (!msg?.content || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(
      msg.content.replace(/[*`#]/g, '').slice(0, 350)
    );
    utter.lang = 'en-IN';
    window.speechSynthesis.speak(utter);
  }, [lastAssistantId, streaming, ttsEnabled]);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;
    setInput('');
    onSend(text);
  };

  const toggleVoice = () => {
    const SpeechRecognition =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    if (listening) {
      setListening(false);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SpeechRecognition as any)();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    rec.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const transcript = event.results[0][0].transcript;
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const quickChips = [
    ...(timeContext?.prompts || []),
    'Order something spicy under 300 in 30 mins',
    'Kuch Hinglish chatpata dikhao under ₹300',
    'I want prawn curry',
    'Order from Dosa Junction 7, whatever they recommend',
  ].slice(0, 5);

  return (
    <div className="flex h-full flex-col bg-stone-50">
      {/* Scrollable Chat History */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        {activeOrder && (
          <LiveOrderCard
            order={activeOrder}
            onAdvance={onAdvanceOrder}
            onCancel={onCancelOrder}
          />
        )}

        {messages.length === 0 ? (
          <div className="mx-auto flex max-w-2xl flex-col items-center justify-center py-8 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-lg shadow-orange-200">
              <Sparkles className="h-7 w-7" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-stone-900">
              Hey {user.name.split(' ')[0]}, what are you craving?
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-stone-500">
              {timeContext
                ? `${timeContext.emoji} ${timeContext.period} · ${timeContext.headline}`
                : 'Genie orders safely over Twiggy MCP — every diet & allergen rule is enforced in code.'}
            </p>

            {/* G2: Your Usual Card */}
            {usual && usual.top_dishes.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onSend(
                    `Order my usual: ${usual.top_dishes[0].dish_name} (${usual.top_dishes[0].dish_id}) from ${usual.top_dishes[0].restaurant_name}`
                  )
                }
                className="mt-6 flex w-full max-w-md items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-white p-3.5 text-left shadow-sm hover:border-orange-300 hover:shadow transition"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                    <RotateCcw className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">
                      Your Usual
                    </p>
                    <p className="text-sm font-semibold text-stone-900">
                      {usual.top_dishes[0].dish_name}
                    </p>
                    <p className="text-xs text-stone-500">
                      {usual.top_dishes[0].restaurant_name} · ₹{usual.top_dishes[0].unit_price}
                    </p>
                  </div>
                </div>
                <span className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white">
                  Order
                </span>
              </button>
            )}

            {/* Quick Chips */}
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => onSend(chip)}
                  className="rounded-full border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 shadow-xs hover:border-orange-300 hover:bg-orange-50/60 hover:text-orange-700 transition"
                >
                  {chip}
                </button>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-[11px] text-stone-400">
              <span>🛡️ Code-enforced diet & allergen guardrails</span>
              <span>•</span>
              <span>🔐 Confirmation ID required to order</span>
              <span>•</span>
              <span>🎤 Voice + Hinglish ready</span>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[82%] rounded-2xl rounded-br-md bg-orange-500 px-4 py-2.5 text-[14.5px] leading-relaxed text-white shadow-sm">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full max-w-[92%]">
                    {msg.tool_calls && msg.tool_calls.length > 0 && (
                      <ToolCallDrawer calls={msg.tool_calls} />
                    )}
                    <div className="rounded-2xl rounded-bl-md border border-stone-200/80 bg-white px-4 py-3 shadow-xs">
                      {msg.content ? (
                        <FormattedText text={msg.content} />
                      ) : (
                        <div className="flex items-center gap-1.5 py-1 text-sm text-stone-400">
                          <span className="h-2 w-2 rounded-full bg-orange-400 animate-bounce" />
                          <span className="h-2 w-2 rounded-full bg-orange-400 animate-bounce [animation-delay:120ms]" />
                          <span className="h-2 w-2 rounded-full bg-orange-400 animate-bounce [animation-delay:240ms]" />
                        </div>
                      )}
                      {msg.metadata?.latency_ms !== undefined && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-1.5 text-[10.5px] text-stone-400">
                          <span>{msg.metadata.model || 'genie'}</span>
                          <span>·</span>
                          <span>{msg.metadata.latency_ms}ms</span>
                          {typeof msg.metadata.cost_usd === 'number' && (
                            <>
                              <span>·</span>
                              <span>${msg.metadata.cost_usd.toFixed(5)}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-stone-200 bg-white px-4 py-3 sm:px-6">
        <form
          onSubmit={submit}
          className="mx-auto flex max-w-3xl items-center gap-2"
        >
          <button
            type="button"
            onClick={toggleVoice}
            title="Voice input (English/Hinglish)"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
              listening
                ? 'border-red-400 bg-red-50 text-red-600 animate-pulse'
                : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              listening
                ? 'Listening… speak your order'
                : 'Try: "something spicy under ₹300, no peanuts" or "make it two"'
            }
            disabled={streaming}
            className="h-10 flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 disabled:opacity-60"
          />

          <button
            type="button"
            onClick={() => {
              if (ttsEnabled) window.speechSynthesis?.cancel();
              setTtsEnabled((v) => !v);
            }}
            title={ttsEnabled ? 'Disable voice replies' : 'Read replies aloud'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
              ttsEnabled
                ? 'border-orange-300 bg-orange-50 text-orange-600'
                : 'border-stone-200 bg-stone-50 text-stone-500 hover:bg-stone-100'
            }`}
          >
            {ttsEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              disabled={streaming}
              title="Clear chat"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}

          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-sm font-semibold text-white shadow-sm hover:bg-orange-600 transition disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
