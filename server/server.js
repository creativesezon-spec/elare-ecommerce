import { env } from './config/env.js';
import { checkDbHealth, closePool } from './config/db.js';
import { createApp } from './app.js';

const app = await createApp();
await checkDbHealth();

const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(
    `Elaré server listening on 0.0.0.0:${env.port} (${env.nodeEnv})`
  );
});

async function shutdown(signal) {
  console.log(`[Elaré Server] Received ${signal}. Closing HTTP server and PostgreSQL pool...`);
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
