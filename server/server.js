import { env } from './config/env.js';
import { createApp } from './app.js';

const app = createApp();

app.listen(env.port, () => {
  console.log(
    `Elaré server listening on http://localhost:${env.port} (${env.nodeEnv})`
  );
});
