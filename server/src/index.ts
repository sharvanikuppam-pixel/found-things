import { loadConfig } from './config/env';
import { createApp } from './app';
import { logger } from './utils/logger';

const config = loadConfig();
const app = createApp({ config });

const server = app.listen(config.port, '0.0.0.0', () => {
  logger.info('Server started', {
    port: config.port,
    nodeEnv: config.nodeEnv,
  });
});

function shutdown(signal: string) {
  logger.info('Shutdown signal received', { signal });
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
