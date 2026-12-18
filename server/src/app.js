import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { checkDatabaseConnection } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const app = express();

// Core security & request-parsing middleware
app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Health check verifies both API responsiveness and database connectivity
app.get('/api/health', async (_req, res) => {
  try {
    await checkDatabaseConnection();

    return res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        db: 'connected',
        environment: env.NODE_ENV,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    if (env.NODE_ENV !== 'test') {
      console.error('Health check database failure:', err.message);
    }

    return res.status(503).json({
      success: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database connection failed',
      },
    });
  }
});

// Domain routes (auth, users, teams, categories, tickets) will be mounted here starting in Milestone 1

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
