import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import assistantRouter from './routes/assistant.js';
import logger from './lib/logger.js';

const requiredEnv: string[] = [];
for (const key of requiredEnv) {
  if (!process.env[key]) {
    logger.error({ key }, 'Missing required environment variable');
    process.exit(1);
  }
}

const app = express();
const port = parseInt(process.env.PORT || '3003', 10);

app.use(helmet());

app.use((req, res, next) => {
  const id = (req.headers['x-request-id'] as string) || crypto.randomUUID();
  req.headers['x-request-id'] = id;
  res.setHeader('x-request-id', id);
  next();
});

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5176',
  credentials: true,
}));

app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
}));

const assistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api/assistant', assistantLimiter, assistantRouter);

const server = app.listen(port, () => {
  logger.info({ port }, 'Server started');
});

let isShuttingDown = false;

function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info({ signal }, 'Shutdown signal received — draining connections');

  const forceTimer = setTimeout(() => {
    logger.warn('Forcing shutdown after 30s timeout');
    process.exit(1);
  }, 30_000);
  forceTimer.unref();

  if (server) {
    server.close(() => {
      logger.info('HTTP server closed');
      process.exit(0);
    });
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
