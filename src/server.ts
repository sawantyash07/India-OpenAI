import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config, ROOT_DIR } from './config.js';
import { seedDatabase } from './seed.js';
import { apiRouter } from './routes/api.js';
import { handleMcpHttpRequest } from './mcp/server.js';

export function createApp() {
  // Seed idempotently on startup (preserves existing users/orders)
  seedDatabase({ quiet: false });

  const app = express();
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  // Remote Streamable HTTP MCP endpoint (authenticated per user via Bearer token)
  app.all('/mcp', handleMcpHttpRequest);

  // Commerce, Auth, Eval Token, Chat & Group Order REST API
  app.use('/api', apiRouter);

  // Serve built React frontend in production
  const clientDist = path.join(ROOT_DIR, 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'Twiggy Genie API & MCP Server',
        status: 'running',
        mcp_endpoint: '/mcp',
        eval_token_endpoint: 'POST /api/eval/token',
        note: 'Frontend not built yet. Run `npm run build:client` or `npm run dev:client`.',
      });
    });
  }

  return app;
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isMain) {
  const app = createApp();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`\n🚀 Twiggy Genie server listening on http://localhost:${config.port}`);
    console.log(`🔌 Streamable HTTP MCP endpoint: http://localhost:${config.port}/mcp`);
    console.log(`🧪 Eval token endpoint: POST http://localhost:${config.port}/api/eval/token`);
    console.log(`🤖 LLM Provider: ${config.llm.provider} (${config.llm.model})\n`);
  });
}
