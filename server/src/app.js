import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { checkDatabaseConnection } from './config/db.js';
import { csrfOriginCheck } from './middleware/csrfOriginCheck.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import teamsRoutes from './modules/teams/teams.routes.js';
import categoriesRoutes from './modules/categories/categories.routes.js';
import ticketsRoutes from './modules/tickets/tickets.routes.js';
import aiRoutes from './modules/ai/ai.routes.js';
import slaRoutes from './modules/sla/sla.routes.js';
import knowledgeRoutes from './modules/knowledge/knowledge.routes.js';
import copilotRoutes from './modules/knowledge/copilot.routes.js';

const app = express();

// Render's web service proxy is the single trusted hop. This lets middleware
// such as express-rate-limit use the visitor IP from X-Forwarded-For.
app.set('trust proxy', 1);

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

app.use('/api', csrfOriginCheck);

app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/teams', teamsRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/sla', slaRoutes);
app.use('/api/knowledge', knowledgeRoutes);
app.use('/api/copilot', copilotRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
