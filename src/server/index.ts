import { loadConfig } from '../configuration/config.js';
import { createApp } from './app.js';
import { log } from '../utilities/log.js';
try {
  const config = loadConfig();
  const server = createApp(config).listen(config.PORT, config.HOST, () => log('info', 'server_started', { host: config.HOST, port: config.PORT }));
  const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 10000).unref(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
} catch { log('error', 'invalid_configuration'); process.exit(1); }
