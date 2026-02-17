import express, { Express } from 'express';
import cors from 'cors';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import config from './config';
import { setupSwagger } from './config/swagger';
import logger, { morganStream } from './config/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimiter';
import {
  securityHeaders,
  corsConfig,
  requestIdMiddleware,
  requestSizeLimit,
  trustProxy,
  additionalSecurityHeaders,
} from './middleware/security';
import * as healthController from './controllers/health.controller';
import routes from './routes/index';

const app: Express = express();

// ============================================================================
// Trust Proxy (for reverse proxies, load balancers, nginx)
// ============================================================================
trustProxy(app);

// ============================================================================
// Security Middleware (must be first)
// ============================================================================
app.use(securityHeaders);
app.use(cors(corsConfig));
app.use(additionalSecurityHeaders);

// ============================================================================
// Request ID Middleware (for distributed tracing - early in chain)
// ============================================================================
app.use(requestIdMiddleware);

// ============================================================================
// Stripe Webhook Route (must be before body parser for signature verification)
// ============================================================================
import { webhookRouter } from './routes/payment.routes';
app.use(`/api/${config.apiVersion}/payments`, webhookRouter);

// ============================================================================
// Body Parsing Middleware
// ============================================================================
app.use(express.json(requestSizeLimit.json));
app.use(express.urlencoded(requestSizeLimit.urlencoded));

// ============================================================================
// Logging Middleware
// ============================================================================
// Use different format for development vs production
const morganFormat = config.env === 'production' ? 'combined' : 'dev';
app.use(morgan(morganFormat, { stream: morganStream }));

// ============================================================================
// Health Check Endpoints (before rate limiting)
// ============================================================================
app.get('/health', healthController.healthCheck);
app.get('/health/readiness', healthController.readinessProbe);
app.get('/health/liveness', healthController.livenessProbe);

// ============================================================================
// API Documentation (development and staging only)
// ============================================================================
if (config.env !== 'production') {
  try {
    const swaggerSpec = setupSwagger();
    app.use(
      '/api-docs',
      swaggerUi.serve,
      swaggerUi.setup(swaggerSpec, {
        customCss: '.swagger-ui .topbar { display: none }',
        customSiteTitle: 'Micro Insurance API Documentation',
        customfavIcon: '/favicon.ico',
        swaggerOptions: {
          persistAuthorization: true,
          displayRequestDuration: true,
          filter: true,
          showExtensions: true,
          showCommonExtensions: true,
        },
      })
    );
    logger.info('Swagger documentation available at /api-docs');
  } catch (error) {
    logger.warn('Failed to setup Swagger documentation:', error);
  }
}

// ============================================================================
// Rate Limiting & API Routes
// ============================================================================
const apiPrefix = `/api/${config.apiVersion}`;

// Apply rate limiting to all API routes
app.use(apiPrefix, apiLimiter);

// Mount all routes with API prefix
app.use(apiPrefix, routes);

// ============================================================================
// Error Handling (must be last)
// ============================================================================
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
