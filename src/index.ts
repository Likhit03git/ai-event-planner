import { createApp } from './app.js';

const rawPort = process.env.PORT?.trim();
const parsedPort = rawPort ? Number(rawPort) : 3000;
const port =
  Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 3000;
const host = '0.0.0.0';

const app = createApp();
const server = app.listen(port, host, () => {
  console.log(`AI Event Planner listening on http://${host}:${String(port)}`);
});

function shutdown(): void {
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
