import React, { useState } from 'react';
import { Check, Copy, Plug, X } from 'lucide-react';

export function McpInfoModal({
  token,
  onClose,
}: {
  token: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const baseUrl = window.location.origin;
  const mcpUrl = `${baseUrl}/mcp`;

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const curlEval = `curl -X POST ${baseUrl}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`;

  const copy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-900 text-white">
              <Plug className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-stone-900">Connect over MCP</h2>
              <p className="text-xs text-stone-500">
                Streamable HTTP endpoint for Claude Desktop, Cursor & MCP Inspector
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700">
                Remote MCP URL (Streamable HTTP)
              </span>
              <button
                type="button"
                onClick={() => copy('url', mcpUrl)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-600 hover:underline"
              >
                {copied === 'url' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied === 'url' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="rounded-xl bg-stone-900 px-3 py-2 font-mono text-xs text-orange-300">
              {mcpUrl}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700">
                Claude Desktop / Cursor Config (scoped to your profile)
              </span>
              <button
                type="button"
                onClick={() => copy('cfg', claudeConfig)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-600 hover:underline"
              >
                {copied === 'cfg' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied === 'cfg' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl bg-stone-900 p-3 font-mono text-[11px] text-stone-100">
              {claudeConfig}
            </pre>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700">
                Generate Fresh Test Token (Automated Eval Contract)
              </span>
              <button
                type="button"
                onClick={() => copy('eval', curlEval)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-600 hover:underline"
              >
                {copied === 'eval' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied === 'eval' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl bg-stone-100 p-3 font-mono text-[11px] text-stone-800 border border-stone-200">
              {curlEval}
            </pre>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600">
            <strong>Exposed MCP tools:</strong>{' '}
            <span className="font-mono text-[11px]">
              search_restaurants, get_menu, add_to_cart, update_cart_item, view_cart, clear_cart, preview_order, place_order, track_order, cancel_order, get_past_orders
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
