import { createApp } from '../dist/server.js';

// Initialize singleton Express app (seeds /tmp/twiggy.db idempotently on cold start)
const app = createApp();

export default app;
