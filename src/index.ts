import { createApp } from './app.js';
import { resolveGeminiEnvConfig } from './services/geminiClient.js';

const rawPort = process.env.PORT?.trim();
const parsedPort = rawPort ? Number(rawPort) : 3000;
const port =
  Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 3000;
const host = '0.0.0.0';

const { apiKey, model } = resolveGeminiEnvConfig();
if (!apiKey) {
  console.warn(
    'Startup warning: GEMINI_API_KEY is not set. Static preview works, but POST /api/plan will return a configuration error until GEMINI_API_KEY is provided.'
  );
}

const app = createApp();
const server = app.listen(port, host, () => {
  console.log(`AI Event Planner listening on http://${host}:${String(port)} (model: ${model})`);
});

function shutdown(): void {
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
